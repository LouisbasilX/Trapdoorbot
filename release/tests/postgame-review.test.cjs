'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {Worker}=require('node:worker_threads');
const pub=path.resolve(__dirname,'../browser-assets');
const text=f=>fs.readFileSync(path.resolve(pub,f),'utf8');
vm.runInThisContext(text('core.js'));
vm.runInThisContext(text('review-rules.js'));
const R=TrapdoorReview;
const {TrapdoorGame}=requireTrap('./trapdoorRules');
const fixtures=JSON.parse(fs.readFileSync(path.resolve(__dirname,'./postgame-fixtures.json'),'utf8'));
const from=moves=>({version:1,moves,result:R.replay(moves).result});
test('review accepts completed real histories and rejects active, forged, malformed histories',()=>{
 const completed=from(fixtures[0].moves);assert(R.validate(completed).game.isGameOver());
 assert.throws(()=>R.validate({version:1,moves:['e2e4'],result:null}),/completed/);
 assert.throws(()=>R.validate({...completed,result:{...completed.result,winner:completed.result.winner==='w'?'b':'w'}}),/match the board/);
 assert.throws(()=>R.validate({version:1,moves:['e2e5'],result:completed.result}),/match Trapdoor rules/);
 assert.throws(()=>R.validate({version:1,moves:Array(401).fill('e2e4'),result:completed.result}),/move list/);
 const roomResult=R.validate({version:1,moves:['e2e4'],result:{status:'resignation',winner:'w',reason:'Black resigned.'}});
 assert.equal(roomResult.result.winner,'w');
 assert.throws(()=>R.validate({version:1,moves:['e2e4'],result:{status:'resignation',winner:null}}),/not finished/);
});
test('UCI parser discards incomplete and bounded information, and no score alone earns Brilliant',()=>{
 assert.equal(R.parseInfo('info depth 5 score cp 134 upperbound nodes 4095 pv e2e4 e7e5'),null);
 assert.equal(R.parseInfo('info depth 5 score cp 134 nodes 4095 pv e2z4'),null);
 assert.deepEqual(R.parseInfo('info depth 5 score cp 134 nodes 4095 pv e2e4 e7e5'),{kind:'cp',value:134,nodes:4095,depth:5,pv:['e2e4','e7e5']});
 const before=new TrapdoorGame();
 assert.equal(R.tactic(before,'e2e4',{kind:'cp',value:240,depth:10,pv:['e2e4']},{kind:'cp',value:0,depth:10,pv:['d2d4']}),null);
 const f=new TrapdoorGame('7k/p7/8/8/8/8/P3K3/8 b - - 0 12');
 assert.equal(R.tactic(f,'h8g7',{kind:'cp',value:1400,depth:10,pv:['h8g7']},{kind:'cp',value:-1000,depth:10,pv:['a7a6']}),null,'obvious final king step is not brilliant');
});
const bootstrap=`
const {parentPort,workerData}=require('node:worker_threads'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL,fileURLToPath}=require('node:url'),base=workerData.pub;
global.self=global;self.crossOriginIsolated=true;self.location=pathToFileURL(path.join(base,'review-worker.js'));
self.postMessage=data=>parentPort.postMessage(data);
global.fetch=async url=>new Response(fs.readFileSync(fileURLToPath(url)));
global.importScripts=(...files)=>files.forEach(file=>{
 const f=file.startsWith('file:')?fileURLToPath(file):path.resolve(base,file);
 if(!f.endsWith('/stockfish.js')){vm.runInThisContext(fs.readFileSync(f,'utf8'),{filename:f});return;}
 const factory=require(f);
 global.TrapdoorWasm=options=>factory({...options,locateFile:w=>fileURLToPath(options.locateFile(w)),mainScriptUrlOrBlob:fileURLToPath(options.mainScriptUrlOrBlob)});
});
vm.runInThisContext(fs.readFileSync(path.join(base,'review-worker.js'),'utf8'),{filename:'review-worker.js'});
parentPort.on('message',data=>self.onmessage({data}));
`;
function start(){
 const w=new Worker(bootstrap,{eval:true,workerData:{pub}});
 return {w,send:data=>new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('timeout')),16000);
  w.once('message',m=>{clearTimeout(t);resolve(m);});
  w.once('error',e=>{clearTimeout(t);reject(e);});
  w.postMessage(data);
 })};
}
test('exact shipped WASM scores reconstructable legal line and traverses the actual drop',async()=>{
 const {w,send}=start();
 try{
  const sample=fixtures[0], input=from(sample.moves);
  const accepted=await send({type:'init',game:input});
  assert.equal(accepted.type,'ready');
  assert.equal(accepted.engine.sha256,'bd6a6b83fdff98ff5e7a721f7a64abb9abc7afca59d7aa07849c14ae6ce73e88');
  const indices=[0,20,21,22,23];
  for(const idx of indices){
   const reading=await send({type:'move',index:idx});
   assert.equal(reading.type,'move',reading.error);
   assert.equal(reading.row.uci,sample.moves[idx]);assert.equal(reading.row.index,idx);
   const row=reading.row;
   if([0,22].includes(idx))assert(row.best&&row.playedLine,'missing an engine score');
   const pos=R.replay(sample.moves.slice(0,idx));
   if(row.best)assert(R.line(pos,row.best.pv));
   if(row.playedLine)assert.equal(row.playedLine.pv[0],sample.moves[idx]);
   if(idx===23)assert.equal(row.drop,true);
   console.log(idx,row.played,row.best?.san[0],row.playedLine?.kind,row.playedLine?.value,row.tactic?.kind||'no forced tactic');
  }
 }finally{await w.terminate();}
});
if(require.main!==module)module.exports={start,R,from,fixtures};
test('archived sharp cases get only engine-confirmed Trapdoor labels',async()=>{
 for(const sample of fixtures.filter(g=>Number.isInteger(g.analysisIndex))){
  const {w,send}=start();
  try{
   assert.equal((await send({type:'init',game:from(sample.moves)})).type,'ready');
   // Default UI schedules the final move and then the 24th and 23rd turns first.
   for(const prior of [sample.moves.length-1,23,22].filter((i,k,a)=>i>sample.analysisIndex&&i<sample.moves.length&&a.indexOf(i)===k)){
    assert.equal((await send({type:'move',index:prior})).type,'move');
   }
   const sampleReading=await send({type:'move',index:sample.analysisIndex});
   assert.equal(sampleReading.type,'move',sampleReading.error);
   if(sample.take===2&&sample.game===2){
    assert.equal(sampleReading.row.tactic?.kind,'drop sacrifice');
    assert.equal(sampleReading.row.best?.pv[0],'b6e3');
    assert.equal(sampleReading.row.best?.pv[1],'f2e3');
    assert.equal(sampleReading.row.tactic?.alternate,'exf3');
   }else{
    assert.equal(sampleReading.row.tactic,null,'an equivalent forced win is not a brilliant sacrifice');
   }
   console.log('Archive take',sample.take,'game',sample.game,JSON.stringify(sampleReading.row));
  }finally{await w.terminate();}
 }
});
