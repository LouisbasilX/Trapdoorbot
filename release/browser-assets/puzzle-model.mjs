/* Trapdoor Puzzle Lab: only the game's verified move generator decides legality.
   Codes contain replay history, not user-supplied FEN, JS, HTML or solution text. */
export const MAX_HISTORY = 64;
export const MAX_CODE = 190;
export const GOALS = Object.freeze({
  escape: Object.freeze({ label: 'King escape', depth: 1, prompt: 'Find a move that gets your king through the collapse.' }),
  punish: Object.freeze({ label: 'Punish the rim', depth: 1, prompt: 'Win on this move by dropping the opposing king.' }),
  force: Object.freeze({ label: 'Force the trap', depth: 3, prompt: 'Force the opposing king to fall, whatever they play.' }),
  mate: Object.freeze({ label: '6×6 mate', depth: 1, prompt: 'Find checkmate in one on the reduced board.' }),
});
const names = Object.keys(GOALS);
const format = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const promos = ['', 'q', 'r', 'b', 'n'];
const sq = i => String.fromCharCode(97 + (i & 7), 49 + (i >> 3));
const squareIndex = (m,i) => (m.charCodeAt(i)-97) + 8*(m.charCodeAt(i+1)-49);
export const validMove = m => typeof m === 'string' && format.test(m) && m.slice(0,2) !== m.slice(2,4);
const reject = message => { throw new Error(message); };

function asCode(bytes) {
  return 'TD1.' + btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
}
export function encodeCode({ history, goal }) {
  if (!names.includes(goal) || !Array.isArray(history) || history.length > MAX_HISTORY ||
      !history.every(validMove)) reject('Invalid puzzle position or objective.');
  const bytes = [names.indexOf(goal), history.length];
  for (const m of history) {
    const n = squareIndex(m,0) | (squareIndex(m,2)<<6) | (promos.indexOf(m.slice(4))<<12);
    bytes.push(n >> 8, n & 255);
  }
  return asCode(bytes);
}
export function decodeCode(raw) {
  if (typeof raw !== 'string' || raw.length > 240) reject('This puzzle code is too long.');
  const code = raw.trim();
  if (code.length > MAX_CODE || !/^TD1\.[A-Za-z0-9_-]+$/.test(code))
    reject('Expected a TD1 puzzle code.');
  let b;
  try { b = atob(code.slice(4).replaceAll('-','+').replaceAll('_','/')); } catch { reject('Invalid puzzle code.'); }
  const bytes = Array.from(b, c => c.charCodeAt(0));
  const [g, len] = bytes;
  if (bytes.length < 2 || g >= names.length || len > MAX_HISTORY || bytes.length !== 2 + 2*len || asCode(bytes) !== code)
    reject('Corrupt or unsupported puzzle code.');
  const history = [];
  for (let i=2; i<bytes.length; i+=2) {
    const n=(bytes[i]<<8)|bytes[i+1], p=promos[n>>12], a=n&63, z=(n>>6)&63;
    if (p === undefined || a===z) reject('Invalid move in puzzle code.');
    history.push(sq(a)+sq(z)+p);
  }
  return { goal:names[g], history };
}
export function parseImport(value) {
  if (typeof value !== 'string' || value.length > 500) reject('This puzzle input is too long.');
  const text=value.trim();
  if (text.startsWith('TD1.')) return decodeCode(text);
  try {
    const url=new URL(text);
    if(!['https:','http:'].includes(url.protocol)) reject('Expected a web puzzle link.');
    const match = /^#p=(TD1\.[A-Za-z0-9_-]+)$/.exec(url.hash);
    if(match) return decodeCode(match[1]);
  } catch {}
  return reject('Paste a TD1 code or a complete puzzle link.');
}
export function createGame(TrapdoorGame, history) {
  if (!Array.isArray(history) || history.length > MAX_HISTORY || !history.every(validMove)) reject('Invalid puzzle history.');
  const game=new TrapdoorGame();
  for (const move of history) {
    if (!game.move(move)) reject('This puzzle contains an illegal move or continues after the game ended.');
  }
  return game;
}
function outcome(game, attacker, goal) {
  if(goal === 'mate') return game.result?.status === 'checkmate' && game.result.winner === attacker;
  if(goal === 'escape') return game.isSwept && game.board().flat().some(p => p?.type==='k' && p.color===attacker);
  return game.isSwept && game.result?.status === 'king-fell' && game.result.winner === attacker;
}
const sorted=game => [...game.moves()].sort((a,b) => a.uci < b.uci ? -1 : a.uci > b.uci ? 1 : 0);
function positionRules(game, goal) {
  if(!Object.hasOwn(GOALS,goal) || game.result) reject('This puzzle must start from a playable position.');
  if(goal === 'mate'){
    if(!game.isSwept) reject('A reduced-board mate needs a position after the collapse.');
    return 1;
  }
  if(goal === 'force'){
    if(game.isSwept || ![2,3].includes(game.pliesUntilSweep)) reject('A force-the-trap puzzle starts two or three plies before collapse.');
    return game.pliesUntilSweep;
  }
  if(game.isSwept || game.pliesUntilSweep !== 1) reject('This objective requires the final move before collapse.');
  return 1;
}
export function provePuzzle(TrapdoorGame, puzzle) {
  const game=createGame(TrapdoorGame,puzzle.history), goal=puzzle.goal, depth=positionRules(game,goal);
  const attacker=game.turn();
  let left=6500;
  function proof(remaining) {
    if(--left < 0) reject('This puzzle exceeds the verification limit.');
    if(game.result || remaining === 0 || (goal !== 'mate' && game.isSwept))
      return { won:outcome(game,attacker,goal), scope:0 };
    const player=game.turn()===attacker, moves=sorted(game);
    let preferred=null;
    for(const m of moves) {
      if(!game.move(m.uci)) reject('The board rejected one of its own generated moves.');
      const p=proof(remaining-1);
      game.undo();
      const item={won:p.won,scope:p.scope+1,first:m.uci,line:[m.uci,...(p.line??[])]};
      if(player && p.won) return item;
      if(!player && !p.won) return item;
      if(!preferred || item.scope>preferred.scope) preferred=item;
    }
    return preferred ?? { won:false, scope:0, line:[] };
  }
  const lines=Object.create(null), failures=Object.create(null), legal=sorted(game);
  for(const m of legal) {
    if(!game.move(m.uci)) reject('The board rejected one of its own generated moves.');
    const r=proof(depth-1);
    game.undo();
    (r.won?lines:failures)[m.uci]=[m.uci,...(r.line??[])];
  }
  return { goal, lines, failures, legal:legal.length, attacker, depth, tested:6500-left };
}
export function validatePuzzle(TrapdoorGame, candidate) {
  const proof=provePuzzle(TrapdoorGame,candidate);
  const choices=Object.keys(proof.lines).length;
  if(!choices) reject('No legal move achieves this objective.');
  if(choices===proof.legal) reject('Every move works in this position. Pick a more selective challenge.');
  return proof;
}
