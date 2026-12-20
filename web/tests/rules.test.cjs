const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { TrapdoorGame, isRimSquare, isPlayableSquare, START_FEN } = require('../build/core/trapdoorRules');
const { chooseMove, scorePosition, sanitizeWeights, DEFAULT_WEIGHTS } = require('../build/core/engine');
const { promotionGate, randomSource, runExperiment } = require('../build/core/selfplay');

const ep = '8/3pk3/8/4P3/8/8/4K3/8 b - - 0 12';
const legal = (game) => game.moves().map(m => m.uci).sort();
function perft(game, depth) {
  if (!depth) return 1;
  let total = 0;
  for (const move of game.moves()) {
    assert(game.move(move.uci));
    total += perft(game, depth - 1);
    assert(game.undo());
  }
  return total;
}

test('orthodox start perft(1–3): 20, 400, 8902; original game intact', () => {
  const game = new TrapdoorGame();
  assert.deepEqual([1,2,3].map(n => perft(game,n)), [20,400,8902]);
  assert.equal(game.fen(), START_FEN);
  assert.equal(game.historyIndex, 0);
});

test('pre-drop random positions agree with chess.js, independent of game imports', () => {
  const a = new TrapdoorGame(), b = new Chess(), rng = randomSource(814);
  for (let ply = 0; ply < 23; ply++) {
    const moves = b.moves({verbose:true}).map(m => m.from+m.to+(m.promotion??'')).sort();
    assert.deepEqual(legal(a), moves);
    const move = moves[Math.floor(rng()*moves.length)];
    assert(a.move(move));
    assert(b.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]}));
    assert.equal(a.fen(), b.fen());
  }
  assert.equal(a.pliesUntilSweep, 1);
});

test('drop exactly once; interior e.p. persists; undo/redo and clone preserve original', () => {
  const game = new TrapdoorGame(ep);
  assert.equal(game.ply,23);
  assert(!game.isSwept);
  assert(game.move('d7d5'));
  assert.equal(game.ply,24);
  assert(game.isSwept);
  assert(game.moves().every(m=>!isRimSquare(m.from)&&!isRimSquare(m.to)));
  assert.equal(game.fen().split(' ')[3],'d6');
  const state = game.fen();
  const clone = game.clone();
  assert(clone.move('e5d6')?.flags.includes('e'));
  assert.equal(clone.get('d5'), null);
  assert.equal(clone.get('d6').type,'p');
  assert.equal(game.fen(), state);
  assert(game.undo());
  assert.equal(game.fen(),ep);
  assert(!game.isSwept);
  assert(game.redo());
  assert.equal(game.fen(),state);
  assert(game.undo());
  assert(game.move('d7d5'));
  assert.equal(game.fen(),state);
});

test('rim e.p. right expires and both sides’ rim occupants disappear', () => {
  const game = new TrapdoorGame('8/p3k3/8/1P6/8/8/4K3/R6r b - - 10 12');
  assert(game.move('a7a5'));
  assert.equal(game.fen().split(' ')[3], '-');
  assert.equal(game.fen().split(' ')[4], '0');
  for (const sq of ['a5','a1','h1']) assert.equal(game.get(sq),null);
  assert(!legal(game).includes('b5a6'));
});

test('drop recomputes check and SAN after a rim attacker vanishes', () => {
  const game = new TrapdoorGame('7r/4k3/1n6/8/8/2B5/4K3/8 b - - 0 12');
  assert.equal(game.move('h8h2').san, 'Rh2');
  assert.equal(game.get('h2'),null);
  assert(!game.isCheck());
});

test('single king fall selects survivor, simultaneous fall follows project draw policy', () => {
  const single = new TrapdoorGame('4k3/7n/8/8/8/8/4K3/1N6 b - - 0 12');
  assert(single.move('h7f6'));
  assert.equal(single.result.status,'king-fell');
  assert.equal(single.winner,'w');
  assert.deepEqual(single.moves(),[]);
  assert(!single.isCheck());
  assert(single.undo());
  assert(single.get('e8'));
  assert(single.redo());
  assert.equal(single.get('e8'),null);
  const both = new TrapdoorGame('4k3/7n/8/8/8/8/8/1N2K3 b - - 0 12');
  assert(both.move('h7f6'));
  assert.equal(both.result.status,'both-kings-fell');
  assert.equal(both.winner,null);
});

test('reduced promotion supports Q/R/B/N; post-drop histories roundtrip', () => {
  const g = new TrapdoorGame('8/4k3/2P5/8/8/8/4K3/8 w - - 0 13');
  const before=g.fen();
  assert(!g.move('c6c7'));
  assert.deepEqual(g.moves({square:'c6'}).map(m=>m.uci).sort(),['c6c7b','c6c7n','c6c7q','c6c7r']);
  assert(g.move('c6c7n'));
  assert.equal(g.get('c7').type,'n');
  assert(g.undo());
  assert.equal(g.fen(),before);
  assert(g.redo());
  assert.equal(g.get('c7').type,'n');
});

test('post-drop FEN reload preserves halfmove clock, removes castling and rejects bogus square', () => {
  const g = new TrapdoorGame('8/4k3/8/8/8/8/4KQ2/8 w - - 99 18');
  assert.equal(g.fen().split(' ')[4], '99');
  assert(g.move('f2f3'));
  assert.equal(g.result.status,'fifty-move-rule');
  assert(!isPlayableSquare('zz'));
  assert(isPlayableSquare('g7'));
});

test('root perspective takes a free queen for either color, without changing history', () => {
  for (const [fen,move] of [
    ['4k3/8/8/3q4/3R4/8/8/4K3 w - - 0 9', 'd4d5'],
    ['4k3/8/8/3r4/3Q4/8/8/4K3 b - - 0 9', 'd5d4'],
  ]) {
    const game = new TrapdoorGame(fen);
    for (const depth of [1,2,3]) assert.equal(chooseMove(game, DEFAULT_WEIGHTS, {depth}).uci, move);
    assert.equal(game.fen(),fen);
    assert.equal(game.history().length,0);
    assert.equal(scorePosition(game,DEFAULT_WEIGHTS,'w'),-scorePosition(game,DEFAULT_WEIGHTS,'b'));
  }
});

test('self-play has a reproducible bounded smoke run and gate rejects tiny/unfinished sets', () => {
  const cfg={pairs:1,seed:123,maxPly:24};
  const a=[...runExperiment(DEFAULT_WEIGHTS,cfg)];
  const b=[...runExperiment(DEFAULT_WEIGHTS,cfg)];
  assert.deepEqual(a,b);
  assert.equal(a.length,5);
  assert.equal(a.at(-1).stage,'done');
  const r=a.at(-1).score;
  assert.equal(r.wins+r.losses+r.draws+r.truncated,2);
  assert.equal(a.at(-1).promoted,false);
  assert.equal(promotionGate({wins:4,draws:0,losses:0,plies:0,truncated:0},2).promoted,false);
  assert.equal(promotionGate({wins:47,draws:0,losses:0,plies:0,truncated:1},24).promoted,false);
  assert.equal(promotionGate({wins:48,draws:0,losses:0,plies:0,truncated:0},24).promoted,true);
  assert.deepEqual(sanitizeWeights({p:null,n:NaN,k:0,b:'333'}),DEFAULT_WEIGHTS);
});
