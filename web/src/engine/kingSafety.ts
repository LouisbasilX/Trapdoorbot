import { TrapdoorGame, isPlayableSquare, SWEEP_PLY, type Color, type TrapdoorMove } from './trapdoorRules';

type Bound = 0 | 1 | 2; // 0 loss, 1 draw without verified survival, 2 survives or already wins
type Bounds = [Bound, Bound];

export type GuardReason = 'keep' | 'evacuate-before-drop' | 'keep-only-exit-open' | 'proof-budget' | 'no-proven-escape';
export interface KingSafetyDecision {
  reason: GuardReason;
  allowed: string[];
  inspected: number;
}

function interiorKing(game: TrapdoorGame, side: Color): boolean {
  return game.board().some(row => row.some(piece => piece?.color === side && piece.type === 'k' && isPlayableSquare(piece.square)));
}

function terminal(game: TrapdoorGame, side: Color): Bound | null {
  if (game.result) {
    if (game.result.winner) return game.result.winner === side ? 2 : 0;
    return interiorKing(game, side) ? 2 : 1;
  }
  return game.isSwept ? interiorKing(game, side) ? 2 : 0 : null;
}

function directExit(move: TrapdoorMove): boolean {
  return move.piece === 'k' && isPlayableSquare(move.to);
}

export function kingSafetyLegalMoves(moves:TrapdoorMove[]):TrapdoorMove[] {
  const normal=moves.filter(m=>!m.flags.includes('k')&&!m.flags.includes('q'));
  // Keep a sole legal move rather than manufacture an illegal loss.
  return normal.length?normal:moves;
}

function order(moves: TrapdoorMove[], ownTurn: boolean): TrapdoorMove[] {
  return moves.sort((a,b) => {
    if (ownTurn) return Number(directExit(b)) - Number(directExit(a)) ||
      Number(!b.to.startsWith('a') && !b.to.startsWith('h')) - Number(!a.to.startsWith('a') && !a.to.startsWith('h'));
    return Number(directExit(b)) - Number(directExit(a)); // opponent saving its king can turn a double fall into a loss
  });
}

/** Minimax intervals: exhausting work is [uncertain], never a proof of danger or safety. */
function proof(game: TrapdoorGame, own: Color, budget: {left: number}, avoidCastling:boolean): Bounds {
  if(budget.left<=0)return [0,2];
  budget.left--;
  const done=terminal(game,own);
  if(done!==null)return [done,done];
  if(game.ply>=SWEEP_PLY)return [0,2];
  const ours=game.turn()===own;
  let lo:Bound=ours?0:2, hi:Bound=ours?0:2;
  const legal=game.moves();
  const options=order(ours&&avoidCastling?kingSafetyLegalMoves(legal):legal,ours);
  if(!options.length)return [0,2];
  for(const move of options){
    if(!game.move(move.uci))return [0,2];
    const [a,b]=proof(game,own,budget,avoidCastling);
    game.undo();
    if(ours){
      lo=Math.max(lo,a) as Bound;hi=Math.max(hi,b) as Bound;
      if(lo===2)return [2,2]; // one fully safe reply is enough
    }else{
      lo=Math.min(lo,a) as Bound;hi=Math.min(hi,b) as Bound;
      if(hi===0)return [0,0]; // one fully bad opponent reply is enough
    }
    if(budget.left<=0)return ours?[lo,2]:[0,hi];
  }
  return [lo,hi];
}

function earlySurvivesOneReply(game:TrapdoorGame, own:Color, move:TrapdoorMove, budget:{left:number}):boolean {
  if(!game.move(move.uci))return false;
  try {
    const end=terminal(game,own);
    if(end!==null)return end===2;
    for(const reply of game.moves()) {
      if(budget.left<=0)return false;
      budget.left--;
      if(!game.move(reply.uci))return false;
      const safe=interiorKing(game,own) &&
        (!game.result||game.result.winner!== (own==='w'?'b':'w')) &&
        (!game.isCheck()||game.isGameOver()||game.moves().some(m=>m.piece!=='k'||isPlayableSquare(m.to)));
      game.undo();
      if(!safe)return false;
    }
    return true;
  }finally{game.undo();}
}

/**
 * The native Tuned engine still selects the actual move. This function may provide
 * an approved searchmoves set: late exact survival proof or narrow early self-block.
 * No move is applied to the original game. UNKNOWN never overrides Tuned.
 */
export function kingSafetyDecision(game:TrapdoorGame,picked:string,cap=1400,avoidCastling=false):KingSafetyDecision {
  const remaining=Math.max(0,game.pliesUntilSweep);
  const budget={left:Math.max(0,Math.min(2400,Math.trunc(cap)||0))};
  const limit=budget.left;
  const out=(reason:GuardReason,allowed:string[]=[]):KingSafetyDecision=>({reason,allowed,inspected:limit-budget.left});
  if(game.isGameOver()||game.isSwept||remaining<1||remaining>12)return out('keep');
  const moves=game.moves();
  const legal=avoidCastling?kingSafetyLegalMoves(moves):moves, base=legal.find(x=>x.uci===picked);
  if(!base)return out('keep');
  const own=game.turn(), alreadyInterior=interiorKing(game,own);
  if(directExit(base)||(alreadyInterior&&base.piece!=='k'))return out('keep');
  const simulation=game.clone();
  if(!simulation.move(base.uci))return out('keep');
  const result=terminal(simulation,own);
  if(result===2||result===1)return out('keep'); // don't replace a win, survival, or established double-fall draw
  const looksAhead=Math.ceil(remaining/2);
  if(looksAhead>2){
    const exits=legal.filter(directExit);
    // Before the exact endgame window, intervene only if this nonchecking move
    // places a friendly piece on every current interior exit (usually one).
    if(alreadyInterior||base.piece==='k'||!exits.length||!exits.every(m=>m.to===base.to)||
      simulation.historyVerbose().at(-1)?.san.endsWith('+'))return out('keep');
    const cursor=game.clone();
    const safe=exits.filter(move=>earlySurvivesOneReply(cursor,own,move,budget)).map(m=>m.uci);
    return safe.length?out('keep-only-exit-open',safe):out(budget.left<=0?'proof-budget':'no-proven-escape');
  }
  const baseProof=proof(simulation,own,budget,avoidCastling);
  if(baseProof[1]>0)return out(budget.left<=0?'proof-budget':'keep');
  const cursor=game.clone();
  const allowed:string[]=[];
  for(const move of order(legal,true)){
    if(move.uci===picked)continue;
    if(!budget.left)break;
    if(!cursor.move(move.uci))continue;
    if(proof(cursor,own,budget,avoidCastling)[0]===2)allowed.push(move.uci);
    cursor.undo();
    if(allowed.length>=5)break;
  }
  return allowed.length?out('evacuate-before-drop',allowed):out(budget.left<=0?'proof-budget':'no-proven-escape');
}
