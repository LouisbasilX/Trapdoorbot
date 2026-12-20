const {test}=require('node:test');
const assert=require('node:assert/strict');
const {TrapdoorGame}=require('../../web/build/release-experiment/web/src/engine/trapdoorRules.js');
const {lastBlackPlyGuard}=require('../../web/build/release-experiment/release/experimental/last-black-ply-guard.js');
test('one legal interior escape replaces a voluntary single king fall without mutating input',()=>{
 const g=new TrapdoorGame('7k/p7/8/8/8/8/P3K3/8 b - - 0 12');
 const f=g.fen();const result=lastBlackPlyGuard(g,'a7a6');
 assert.equal(result.changed,true);
 assert.equal(result.move,'h8g7');
 assert.equal(g.fen(),f);
 assert(g.move(result.move));
 assert.equal(g.get('g7').type,'k');
});
test('already safe, forced fall, double fall and earlier plies are unchanged',()=>{
 for(const [fen,move] of [
   ['8/p5k1/8/8/8/8/P3K3/8 b - - 0 12','a7a6'],
   ['6k1/p4ppp/8/8/8/8/P3K3/8 b - - 0 12','a7a6'],
   ['7k/p7/8/8/8/8/P7/4K3 b - - 0 12','a7a6'],
   ['7k/p7/8/8/8/8/P3K3/8 b - - 0 11','a7a6'],
 ]) assert.deepEqual(lastBlackPlyGuard(new TrapdoorGame(fen),move),{move,changed:false});
});
