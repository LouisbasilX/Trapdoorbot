const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Worker}=require('node:worker_threads');
const base=process.env.TRAPDOOR_PUBLIC?path.resolve(process.env.TRAPDOOR_PUBLIC):path.resolve(__dirname,'../build/public');
const catalog=JSON.parse(fs.readFileSync(path.join(base,'engine-catalog.json'),'utf8'));
const moves='g2g3 e7e5 e2e4 d8g5 f1h3 f8b4 g1f3 g5h5 h3g2 d7d5 e4d5 e5e4'.split(' ');
const bootstrap=`
const {parentPort,workerData}=require('node:worker_threads'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL,fileURLToPath}=require('node:url'),base=workerData.base;
global.self=global;
self.crossOriginIsolated=true;
self.location=new URL(pathToFileURL(path.join(base,'engine-worker.js')));
self.postMessage=data=>parentPort.postMessage(data);
global.importScripts=file=>{
 const name=file.startsWith('file:')?fileURLToPath(file):path.resolve(base,file);
 if(name.endsWith('stockfish.js')){
  const factory=require(name);
  global.TrapdoorWasm=options=>{
    let first=true;
    return factory({...options,
      print(line){
       if(first&&line.startsWith('bestmove ')){
        first=false;
        // Only the initial choice is overridden in this controlled test fixture.
        // Every restricted UCI response still comes from actual compiled WASM.
        if(workerData.forced)line='bestmove '+workerData.forced;
       }
       options.print(line);
      },
      locateFile:f=>fileURLToPath(options.locateFile(f)),
      mainScriptUrlOrBlob:fileURLToPath(options.mainScriptUrlOrBlob)});
  };
 }else vm.runInThisContext(fs.readFileSync(name,'utf8'),{filename:name});
};
vm.runInThisContext(fs.readFileSync(path.join(base,'engine-worker.js'),'utf8'),{filename:'engine-worker.js'});
self.onmessage({data:workerData.data});
`;
function request(profile,diagnostic,history=moves,forced=null){
 const w=new Worker(bootstrap,{eval:true,workerData:{base,forced,data:{profile,moves:history,nodes:4096,diagnostic}}});
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{w.terminate();reject(Error('Worker timeout'));},16000);
  w.once('message',data=>{clearTimeout(timer);w.terminate();resolve(data);});
  w.once('error',e=>{clearTimeout(timer);w.terminate();reject(e);});
 });
}
test('exact site Worker runs real UCI restricted to Ke2 and returns guard marker',async()=>{
 const result=await request(catalog.find(p=>p.id==='tuned-safety'),'archived-take3-game17');
 assert.equal(result.error,undefined);
 assert.equal(result.move,'e1e2');
 assert.equal(result.guard.changed,true);
 assert.equal(result.guard.unconstrainedMove,'d1e2');
 assert.equal(result.guard.reason,'keep-only-exit-open');
 assert.match(result.guard.liveUnconstrainedMove,/^[a-h][1-8][a-h][1-8][qrbn]?$/);
 console.log('guard marker:',result);
});
test('raw Tuned stays raw even when diagnostic value is sent',async()=>{
 const result=await request(catalog.find(p=>p.id==='tuned'),'archived-take3-game17');
 assert.equal(result.error,undefined);
 assert.match(result.move,/^[a-h][1-8][a-h][1-8][qrbn]?$/);
 assert.equal(result.guard,undefined);
});

const CASTLES=[
 ['Black','e8g8','c2c4 c7c6 d1a4 g8f6 e2e4 e7e5 b1c3 d7d6 a4c2 f8e7 d2d3'],
 ['White','e1g1','g2g3 d7d6 e2e3 e7e6 h2h3 d8e7 c2c3 c8d7 g1f3 d7c6 f1e2 g8f6'],
];
test('real UCI reranks detected castling, leaving raw engine and referee legal moves unchanged',async()=>{
 const {TrapdoorGame}=require('../../web/build/core/trapdoorRules.js');
 for(const [side,castle,replay] of CASTLES){
  const history=replay.split(' '), position=new TrapdoorGame();
  for(const uci of history)assert(position.move(uci));
  const legal=position.moves(), castleMoves=legal.filter(m=>m.flags.includes('k')||m.flags.includes('q')).map(m=>m.uci);
  assert(castleMoves.includes(castle),side+' castle must be legal');
  const [raw,baseline,guarded]=await Promise.all(['tuned','baseline','tuned-safety'].map(id=>request(catalog.find(p=>p.id===id),null,history)));
  for(const result of [raw,baseline,guarded])assert(legal.some(m=>m.uci===result.move),result.error);
  assert(!castleMoves.includes(guarded.move));
  if(castleMoves.includes(raw.move)){
   assert(guarded.guard.changed);
   assert.equal(guarded.guard.unconstrainedMove,raw.move);
  }
  assert.equal(raw.guard,undefined);
  assert.equal(baseline.guard,undefined);
  assert.equal(baseline.move,castle);
  const forced=await request(catalog.find(p=>p.id==='tuned-safety'),null,history,castle);
  assert.equal(forced.guard.reason,'avoid-castling');
  assert.equal(forced.guard.unconstrainedMove,castle);
  assert(legal.some(m=>m.uci===forced.move));
  assert(!castleMoves.includes(forced.move));
  console.log(side,{raw:raw.move,baseline:baseline.move,guarded:guarded.move,forcedInitial:castle,realRestrictedResult:forced.move});
 }
});
