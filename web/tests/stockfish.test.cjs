const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const { TrapdoorGame } = require('../build/core/trapdoorRules');
const { randomSource } = require('../build/core/selfplay');
const fairy = resolve(__dirname,'../../engine/bin/fairy-stockfish');
const orthodox = process.env.STOCKFISH;
const variants = (kind, fen, moves=[], binary=fairy, depth=1) => {
  const uci = ['uci', ...(kind?['setoption name UCI_Variant value '+kind]:[]), 'isready',
    (fen?'position fen '+fen:'position startpos')+(moves.length?' moves '+moves.join(' '):''),
    'go perft '+depth,'quit',''].join('\n');
  const p = spawnSync(binary,{input:uci,encoding:'utf8',timeout:30000});
  assert.equal(p.status,0,p.error?.message || p.stderr);
  assert.match(p.stdout,/Nodes searched:\s*\d+/);
  return { moves:[...p.stdout.matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?):\s+\d+\s*$/gm)].map(m=>m[1]).sort(),
    nodes:Number(/Nodes searched:\s*(\d+)/.exec(p.stdout)[1]) };
};
const fixtures=[
  ['8/3pk3/8/4P3/8/8/4K3/8 b - - 0 12',['d7d5']],
  ['7r/4k3/1n6/8/8/2B5/4K3/8 b - - 0 12',['h8h2']],
  ['8/4k3/2P5/8/8/8/4K3/8 w - - 0 13',[]],
  ['8/4k3/8/2npp3/2BPP3/8/4K3/8 w - - 0 13',[]],
];

test('native patched Fairy-Stockfish: orthodox start perft(4)',{skip:!existsSync(fairy)},()=> {
  assert.equal(variants('chess',null,[],fairy,4).nodes,197281);
});

test('patched Fairy-Stockfish matches TS legal moves across curated sweep and promotion positions',{skip:!existsSync(fairy)},()=> {
  for (const [fen,moves] of fixtures) {
    const game=new TrapdoorGame(fen); moves.forEach(m=>assert(game.move(m)));
    assert.deepEqual(variants('trapdoor',fen,moves).moves,game.moves().map(m=>m.uci).sort(),fen);
  }
});

test('patched Fairy-Stockfish matches TS move sets in deterministic phase-straddling game samples',{skip:!existsSync(fairy)},()=> {
  const start='rnbq1bnr/pppppkpp/8/5p2/4P3/8/PPPPKPPP/RNBQ1BNR w - - 0 11';
  for (const seed of [91,913,4032,8377,11328,18232]) {
    const random=randomSource(seed), g=new TrapdoorGame(start), played=[];
    for (let step=0;step<10&&!g.isGameOver();step++) {
      const moves=g.moves().map(m=>m.uci).sort();
      assert.deepEqual(variants('trapdoor',start,played).moves,moves,`seed ${seed}, ply ${g.ply}: ${g.fen()}`);
      const next=moves[Math.floor(random()*moves.length)]; assert(g.move(next)); played.push(next);
    }
  }
});

test('upstream Stockfish agrees on pre-drop moves and orthodox perft (set STOCKFISH)',{skip:!orthodox},()=> {
  assert.equal(variants(null,null,[],orthodox,4).nodes,197281);
  for (const moves of [[],['e2e4','d7d5','e4d5'],['g1f3','g8f6','e2e4','d7d5']]) {
    const g=new TrapdoorGame(); moves.forEach(m=>assert(g.move(m)));
    assert.deepEqual(variants(null,null,moves,orthodox).moves,g.moves().map(m=>m.uci).sort());
  }
});

test('native search keys distinguish remaining pre-drop plies on an identical board',{skip:!existsSync(fairy)},()=> {
  const f = '8/3pk3/8/4P3/8/8/4K3/8 b - - 0 ';
  function key(mode, moveNumber) {
    const p = spawnSync(fairy, {encoding:'utf8',timeout:15000,
      input:'setoption name UCI_Variant value '+mode+'\nposition fen '+f+moveNumber+'\nd\nquit\n'});
    assert.equal(p.status,0,p.stderr);
    const k=/^Key: ([0-9A-F]+)$/m.exec(p.stdout);
    assert(k,p.stdout);
    return k[1];
  }
  assert.equal(key('chess',11),key('chess',12));
  assert.notEqual(key('trapdoor',11),key('trapdoor',12));
});

test('frozen native profile changes only pre-drop Trapdoor evaluation and not legal moves',{skip:!existsSync(fairy)},()=> {
  const before='4k3/2p5/8/8/8/8/2P1K3/8 w - - 0 11';
  const after='8/4k3/8/8/8/8/2P1K3/8 w - - 0 13';
  function evaluate(variant,fen,tuned) {
    const p=spawnSync(fairy,{encoding:'utf8',timeout:15000,input:[
      'setoption name UCI_Variant value '+variant,'setoption name Use NNUE value false',
      'setoption name Trapdoor King Urgency value '+(tuned?750:0),
      'setoption name Trapdoor Rim Material value '+(tuned?42:0),
      'position fen '+fen,'eval','go perft 1','quit',''
    ].join('\n')});
    assert.equal(p.status,0,p.stderr);
    const e=/Final evaluation\s+([+-]?\d+(?:\.\d+)?)/.exec(p.stdout);
    assert(e,p.stdout);
    return {eval:Number(e[1]),legal:[...p.stdout.matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?):\s+\d+\s*$/gm)].map(m=>m[1]).sort()};
  }
  const first=evaluate('trapdoor',before,false), profile=evaluate('trapdoor',before,true);
  assert(profile.eval>first.eval);
  assert.deepEqual(profile.legal,first.legal);
  assert.deepEqual(evaluate('chess',before,true),evaluate('chess',before,false));
  assert.deepEqual(evaluate('trapdoor',after,true),evaluate('trapdoor',after,false));
});
