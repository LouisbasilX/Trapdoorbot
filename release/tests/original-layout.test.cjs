const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {TrapdoorGame}=require('../../web/build/core/trapdoorRules.js');
const {kingSafetyLegalMoves}=require('../../web/build/core/kingSafety.js');
const ui=vm.runInNewContext(readFileSync(require.resolve('../client/ui-helpers.js'),'utf8')+'\nTrapdoorUi;');
test('drop countdown has no plies, covers both sides, last White move, and actual collapse',()=>{
 assert.equal(ui.dropCountdown(0,'w','w').title,'Drops after Black’s 12th move');
 assert.match(ui.dropCountdown(20,'w','w').subtitle,/2 moves until the drop/);
 assert.match(ui.dropCountdown(21,'b','w').subtitle,/You have 1 move until the drop; Black has 2/);
 assert.match(ui.dropCountdown(21,'b','b').subtitle,/You have 2 moves until the drop; White has 1/);
 assert.match(ui.dropCountdown(22,'w','w').subtitle,/White has one move left/);
 assert.match(ui.dropCountdown(23,'b','b').subtitle,/Black’s next move/);
 assert.equal(ui.dropCountdown(24,'w','w',true,true).title,'The rim has dropped');
 assert.equal(ui.dropCountdown(19,'b',null,true,false).subtitle,'');
});
test('Guard alone filters both castling sides for either color, without touching referee rights',()=>{
 for(const [side,suffix] of [['w',1],['b',8]]){
  const game=new TrapdoorGame('r3k2r/8/8/8/8/8/8/R3K2R '+side+' KQkq - 0 5');
  const full=game.moves();
  const castle=full.filter(m=>m.flags.includes('k')||m.flags.includes('q'));
  assert.deepEqual(castle.map(m=>m.uci).sort(),['e'+suffix+'c'+suffix,'e'+suffix+'g'+suffix]);
  const noCastle=kingSafetyLegalMoves(full);
  assert.equal(noCastle.length,full.length-2);
  assert(!noCastle.some(m=>castle.includes(m)));
  assert.deepEqual(kingSafetyLegalMoves([castle[0]]),[castle[0]]); // defensive always-legal fallback
  for(const m of castle){const replay=game.clone();assert(replay.move(m.uci));}
  assert.equal(game.moves().length,full.length);
 }
});
