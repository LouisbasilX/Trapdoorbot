const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {TrapdoorGame}=require('../../web/build/core/trapdoorRules.js');
const {kingSafetyDecision}=require('../../web/build/core/kingSafety.js');

test('Black final pre-drop turn: sacrifice is preventable; working game is untouched',()=>{
 const g=new TrapdoorGame('7k/p7/8/8/8/8/P3K3/8 b - - 0 12'), start=g.fen();
 const d=kingSafetyDecision(g,'a7a6');
 assert.equal(d.reason,'evacuate-before-drop');
 assert.deepEqual(d.allowed,['h8g7']);
 assert.equal(g.fen(),start);
 assert.equal(g.history().length,0);
 assert.equal(g.clone().move('a7a6')?.uci,'a7a6');
 assert(g.move(d.allowed[0]));
 assert.equal(g.get('g7').type,'k');
 assert(g.isSwept);
});

test('White last turn before Black drop: all opponent replies tested',()=>{
 const g=new TrapdoorGame('8/p3k3/8/8/8/8/P7/4K3 w - - 0 12');
 const d=kingSafetyDecision(g,'a2a3');
 assert.equal(d.reason,'evacuate-before-drop');
 assert(d.allowed.includes('e1e2'));
 for(const next of d.allowed){
  const h=g.clone();assert(h.move(next));
  for(const reply of h.moves()){
   const q=h.clone();assert(q.move(reply.uci));
   assert.notEqual(q.result?.winner,'b');
   assert(q.board().some(row=>row.some(p=>p?.color==='w'&&p.type==='k')));
  }
 }
});

test('ordinary opening, safe king move, already inside, double fall and forced fall are not rewritten',()=>{
 for(const [fen,move] of [
  ['7k/p7/8/8/8/8/P3K3/8 b - - 0 6','a7a6'],
  ['7k/p7/8/8/8/8/P3K3/8 b - - 0 12','h8g7'],
  ['8/p5k1/8/8/8/8/P3K3/8 b - - 0 12','a7a6'],
  ['6k1/p4ppp/8/8/8/8/P3K3/8 b - - 0 12','a7a6'],
  ['7k/p7/8/8/8/8/P7/4K3 b - - 0 12','a7a6'],
 ]) assert.deepEqual(kingSafetyDecision(new TrapdoorGame(fen),move).allowed,[]);
});

test('an immediate winning result is not overridden before the drop',()=>{
 const g=new TrapdoorGame('k1K5/2Q5/8/8/8/8/8/8 w - - 0 12');
 const win=g.moves().find(m=>{const h=g.clone();h.move(m.uci);return h.result?.winner==='w';});
 assert(win);
 assert.equal(kingSafetyDecision(g,win.uci).reason,'keep');
});

test('recorded Take 3 G17: stop Qe2 blocking the only route, but do not claim a solution after it is too late',()=>{
 const source=path.resolve(__dirname,'../../benchmarks/take-03/games.jsonl');
 const game=fs.readFileSync(source,'utf8').trim().split('\n').map(JSON.parse).find(e=>e.game===17);
 const g=new TrapdoorGame();for(const move of game.moves.slice(0,12))assert(g.move(move));
 assert.equal(g.ply,12);
 const early=kingSafetyDecision(g,game.moves[12]);
 assert.equal(game.moves[12],'d1e2');
 assert.equal(early.reason,'keep-only-exit-open');
 assert.deepEqual(early.allowed,['e1e2']);
 const counterfactual=g.clone();assert(counterfactual.move(early.allowed[0]));
 assert.equal(counterfactual.get('e2').type,'k');
 for(const reply of counterfactual.moves()){
  const h=counterfactual.clone();assert(h.move(reply.uci));assert.notEqual(h.result?.winner,'b');
  assert.equal(h.get('e2').type,'k');
 }
 const original=new TrapdoorGame();for(const move of game.moves.slice(0,22))assert(original.move(move));
 assert.equal(original.ply,22);
 assert.deepEqual(kingSafetyDecision(original,game.moves[22]).allowed,[]);
 for(const move of game.moves.slice(22))assert(original.move(move));
 assert.equal(original.result.status,'king-fell');
 assert.equal(original.result.winner,'b');
});

test('proof budget exhaustion never advertises unproved choices',()=>{
 const g=new TrapdoorGame('7k/p7/8/8/8/8/P3K3/8 b - - 0 12');
 assert.deepEqual(kingSafetyDecision(g,'a7a6',0).allowed,[]);
});

test('two own turns: clear an escape route without inventing an illegal immediate king exit',()=>{
 const g=new TrapdoorGame('8/4k3/8/8/8/8/3PPP1P/4K3 w - - 0 11');
 assert(!g.moves().some(m=>m.piece==='k'&&m.to[1]==='2'));
 const d=kingSafetyDecision(g,'h2h3');
 assert.equal(d.reason,'evacuate-before-drop');
 assert(d.allowed.includes('e2e3')||d.allowed.includes('d2d3')||d.allowed.includes('f2f3'), d);
 assert.equal(g.ply,20);
});
