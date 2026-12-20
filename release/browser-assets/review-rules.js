'use strict';
globalThis.TrapdoorReview = (() => {
  const {TrapdoorGame,isRimSquare}=requireTrap('./trapdoorRules');
  const UCI=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
  const external=new Set(['resignation','timeout']);
  const key='trapdoor-finished-review-v1';
  function replay(moves) {
    if(!Array.isArray(moves)||moves.length>400||!moves.every(m=>typeof m==='string'&&UCI.test(m)))throw Error('Invalid finished game move list.');
    const game=new TrapdoorGame();
    for(const m of moves)if(!game.move(m))throw Error('The game moves did not match Trapdoor rules.');
    return game;
  }
  function validate(input) {
    if(input?.version!==1||!input.result)throw Error('Open Review from a completed game.');
    const game=replay(input.moves), r=input.result;
    if(!(r.winner===null||r.winner==='w'||r.winner==='b'))throw Error('Invalid game result.');
    if(game.result){
      if(game.result.winner!==r.winner||game.result.status!==r.status)throw Error('Game result did not match the board.');
      return {game,moves:[...input.moves],result:game.result};
    }
    if(!input.moves.length||!((r.status==='move-limit'&&input.moves.length===400&&r.winner===null)||(external.has(r.status)&&r.winner!==null)))throw Error('This game is not finished.');
    return {game,moves:[...input.moves],result:{status:r.status,winner:r.winner,reason:String(r.reason||r.status).slice(0,140)}};
  }
  function sideColor(c){return c==='w'?'White':'Black';}
  function parseInfo(line) {
    if(!line.startsWith('info depth ')||/\b(?:lowerbound|upperbound)\b/.test(line))return null;
    const v=/\bscore (cp|mate) (-?\d+)\b/.exec(line), d=/\bdepth (\d+)\b/.exec(line), n=/\bnodes (\d+)\b/.exec(line), pv=/\bpv ([^\n]+)$/.exec(line);
    if(!v||!d||!n||!pv)return null;
    const uci=pv[1].trim().split(/\s+/).slice(0,12);
    if(!uci.length||!uci.every(m=>UCI.test(m)))return null;
    const value=Number(v[2]), depth=Number(d[1]), nodes=Number(n[1]);
    if(!Number.isSafeInteger(value)||!Number.isSafeInteger(depth)||!Number.isSafeInteger(nodes))return null;
    return {kind:v[1],value,depth,nodes,pv:uci};
  }
  function valueForComparison(s) {
    if(!s)return null;
    return s.kind==='mate'?(s.value>0?12000-Math.min(1000,s.value):s.value<0?-12000+Math.min(1000,-s.value):-12000):s.kind==='result'?s.value*12000:s.value;
  }
  function fmt(s) {
    if(!s)return 'Not evaluated';
    if(s.kind==='result')return s.value===0?'Draw':s.value>0?'Win':'Loss';
    if(s.kind==='mate')return s.value===0?'Terminal evaluation':(s.value>0?'+':'−')+'M'+Math.abs(s.value);
    return (s.value>0?'+':'')+(s.value/100).toFixed(2);
  }
  function line(game,pv,max=5) {
    const cursor=game.clone(), moves=[];
    for(const uci of pv.slice(0,max)){
      if(cursor.isGameOver())break;
      const move=cursor.move(uci);
      if(!move)return null;
      moves.push(move);
    }
    return moves;
  }
  function kingIn(game,color) {
    return game.board().some(row=>row.some(piece=>piece?.color===color&&piece.type==='k'&&!isRimSquare(piece.square)));
  }
  function outcome(g, own, goal) {
    if(g.result){
      if(goal==='trap')return g.result.status==='king-fell'&&g.result.winner===own?1:-1;
      return (!g.result.winner||g.result.winner===own)&&(kingIn(g,own)||g.result.winner===own)?1:-1;
    }
    return g.isSwept?(goal==='escape'&&kingIn(g,own)?1:-1):0;
  }
  /** Search through the actual drop, with exact 3-valued minimax and a shared node cap. */
  function proof(g, own, goal, budget) {
    if(--budget.left<0)return 0;
    const done=outcome(g,own,goal);
    if(done||g.isGameOver()||g.isSwept)return done;
    const ours=g.turn()===own;
    const next=g.moves().sort((a,b)=>Number(!isRimSquare(b.to)&&b.piece==='k')-Number(!isRimSquare(a.to)&&a.piece==='k'));
    let unresolved=false;
    for(const m of next){
      if(!g.move(m.uci))return 0;
      const p=proof(g,own,goal,budget);
      g.undo();
      if(ours&&p===1)return 1;
      if(!ours&&p===-1)return -1;
      if(!p)unresolved=true;
      if(budget.left<=0)return 0;
    }
    return !next.length||unresolved?0:ours?-1:1;
  }
  function tactic(g,played,best,alternative,cap=2600) {
    // No generic sharpness label: only a specific, checkable effect at the rim.
    // At least one answer must be available; simply walking off the rim on move 12 is not brilliant.
    if(g.pliesUntilSweep<2||g.pliesUntilSweep>4||!best||!alternative||best.depth<3||alternative.depth<3||best.pv[0]!==played)return null;
    const base=line(g,best.pv), alt=line(g,alternative.pv);
    if(!base?.length||!alt?.length||alt[0].uci===played)return null;
    const separation=valueForComparison(best)-valueForComparison(alternative);
    if(separation<110)return null;
    const own=g.turn(), after=g.clone(), other=g.clone();
    if(!after.move(played)||after.isGameOver()||!other.move(alt[0].uci))return null;
    if(after.moves().length<2)return null;
    const gift=base[0].piece!=='k'&&base[0].piece!=='p'&&base[1]?.captured===base[0].piece&&base[1]?.to===base[0].to;
    const budget={left:Math.min(2600,Math.max(0,Math.trunc(cap)))};
    if(base[0].piece!=='k'&&proof(after,own,'trap',budget)===1&&proof(other,own,'trap',budget)===-1){
      return {kind:gift?'drop sacrifice':'forced rim trap',alternate:alt[0].san,reason:gift?'The checked line gives up the '+({q:'queen',r:'rook',n:'knight',b:'bishop'}[base[0].piece]||'piece')+' on '+base[0].to+'. Every legal reply still leaves the opposing king forced to fall.':'Every legal reply lets the mover force the opposing king to fall. The engine’s strongest other tested move does not force that outcome.'};
    }
    if(!kingIn(g,own)&&!kingIn(after,own)&&base[0].piece!=='k'&&proof(after,own,'escape',budget)===1&&proof(other,own,'escape',budget)===-1){
      return {kind:gift?'evacuation sacrifice':'evacuation setup',alternate:alt[0].san,reason:'The king stays on the rim for this move, but a safe route survives every legal reply. The engine’s strongest other tested move lets the opponent prevent that escape.'};
    }
    return null;
  }
  return {key,replay,validate,UCI,sideColor,parseInfo,fmt,line,valueForComparison,tactic};
})();
