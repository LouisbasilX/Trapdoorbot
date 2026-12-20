import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { BANK } from '../browser-assets/puzzle-bank.mjs';
import { MAX_CODE, MAX_HISTORY, encodeCode, decodeCode, parseImport, createGame, provePuzzle, validatePuzzle } from '../browser-assets/puzzle-model.mjs';
const at=name=>new URL('../browser-assets/'+name,import.meta.url);
const {TrapdoorGame}=vm.runInNewContext(readFileSync(at('core.js'),'utf8')+";requireTrap('./trapdoorRules')");

for(const p of BANK){
  test(p.title+' matches the archive and has the expected fully checked solution set',()=>{
    const replay=readFileSync(at('replays/take-0'+p.take+'.html'),'utf8');
    const archive=JSON.parse(replay.match(/<script type="application\/json" id="data">([^<]+)/)[1]);
    const real=archive.replay.find(g=>g.game===p.match);
    assert.deepEqual(p.history,real.uci.slice(0,p.history.length));
    const g=createGame(TrapdoorGame,p.history);
    assert.equal(g.fen().split(' ')[0],real.frames[g.ply][0]);
    assert.equal(g.isSwept,real.frames[g.ply][1]);
    const proof=validatePuzzle(TrapdoorGame,p);
    assert.deepEqual(Object.keys(proof.lines),p.expected);
    assert.equal(Object.keys(proof.lines).length+Object.keys(proof.failures).length,proof.legal);
    assert.ok(proof.tested <= 6500);
    for(const line of Object.values(proof.lines)){
      const demonstration=createGame(TrapdoorGame,p.history);
      for(const uci of line)assert.ok(demonstration.move(uci));
      if(p.goal==='escape') {
        assert.ok(demonstration.isSwept);
        assert.ok(demonstration.board().flat().some(piece=>piece?.color===proof.attacker && piece.type==='k'));
      } else {
        assert.equal(demonstration.result.winner,proof.attacker);
        assert.equal(demonstration.result.status,p.goal==='mate'?'checkmate':'king-fell');
      }
    }
  });
}
test('force proof genuinely covers each legal enemy reply; counterexamples fail',()=>{
  const p=BANK.find(p=>p.goal==='force'), g=createGame(TrapdoorGame,p.history), proof=provePuzzle(TrapdoorGame,p);
  assert.equal(proof.depth,2);
  assert.ok(g.move(Object.keys(proof.lines)[0]));
  assert.ok(g.moves().length > 1);
  for(const reply of g.moves()) {
    assert.ok(g.move(reply.uci));
    assert.equal(g.result?.status,'king-fell');
    assert.equal(g.result?.winner,'w');
    g.undo();
  }
  const bad=Object.values(proof.failures).find(line=>line.length>1);
  const fail=createGame(TrapdoorGame,p.history);
  for(const uci of bad) assert.ok(fail.move(uci));
  assert.notEqual(fail.result?.winner,'w');
});
test('canonical puzzle codes round-trip full legal history and preserve phase',()=>{
  for(const p of BANK){
    const c=encodeCode(p);
    assert.equal(c.length, 4+Math.ceil((2+2*p.history.length)*4/3));
    assert.ok(c.length<=MAX_CODE);
    const x=decodeCode(c);
    assert.deepEqual(x,{history:p.history,goal:p.goal});
    assert.equal(encodeCode(x),c);
    assert.deepEqual(parseImport('https://example.test/puzzles.html#p='+c),x);
    assert.deepEqual(Object.keys(validatePuzzle(TrapdoorGame,x).lines),p.expected);
  }
});
test('bounded imports reject malformed, unsupported, illegal and misplaced input',()=>{
  const code=encodeCode(BANK[0]);
  for(const bad of ['', 'td1.ab', 'TD2.AA', 'TD1.'+'A'.repeat(MAX_CODE+1), code+'a', code+'=', code+'-evil', 'javascript:alert(1)#p='+code, 'https://x.test/'+ '#p='+code+'&foo=bar','https://x.test/'.padEnd(501,'a')])
    assert.throws(()=>parseImport(bad),Error);
  assert.throws(()=>encodeCode({goal:'escape',history:Array(MAX_HISTORY+1).fill('a2a3')}),/Invalid puzzle/);
  assert.throws(()=>decodeCode('TD1.AAEAAA'),/Invalid move/); // compact encoding yields a1–a1
  assert.throws(()=>createGame(TrapdoorGame,['e2e8']),/illegal move/);
  assert.throws(()=>validatePuzzle(TrapdoorGame,{goal:'escape',history:['e2e4']}),/final move/);
  assert.throws(()=>validatePuzzle(TrapdoorGame,{goal:'mate',history:BANK[0].history}),/after the collapse/);
  assert.throws(()=>validatePuzzle(TrapdoorGame,{goal:'punish',history:BANK[0].history}),/No legal move/);
});
