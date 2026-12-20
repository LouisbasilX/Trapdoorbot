'use strict';
importScripts('./core.js','./review-rules.js');
const R=TrapdoorReview;
// Immutable existing profile, not the current live selector, play strength or guard.
const TAG='5586f02aae08045a022e17c197349a3bdcc75f3e';
const SHA='bd6a6b83fdff98ff5e7a721f7a64abb9abc7afca59d7aa07849c14ae6ce73e88';
const FILE='./engines/tuned-safety/5586f02aae08-elo-v1/stockfish.js';
const NODES=4096;
let engine, loading, validated, latest, variant=false, pending=false, completed;
const post=(data)=>self.postMessage(data);
function loadEngine(){
 if(loading)return loading;
 loading=(async()=>{
  if(!self.crossOriginIsolated)throw Error('The review engine requires a securely isolated tab.');
  const path=new URL(FILE,self.location.href);
  const binary=await fetch(new URL('stockfish.wasm',path),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!binary.ok)throw Error('Pinned review engine file is unavailable.');
  const bytes=await binary.arrayBuffer();
  if(bytes.byteLength<1024||bytes.byteLength>4*1024*1024)throw Error('Review engine size mismatch.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==SHA)throw Error('Review engine digest mismatch.');
  importScripts(path.href);
  engine=await TrapdoorWasm({
    wasmBinary:new Uint8Array(bytes),locateFile:f=>new URL(f,path).href,mainScriptUrlOrBlob:path.href,
    print(line){
      if(/^info string variant trapdoor\b/.test(line))variant=true;
      const v=R.parseInfo(line);
      if(v&&(!latest||v.depth>=latest.depth))latest=v;
      const match=/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)\b/.exec(line);
      if(match)completed=match[1];
    },
  });
  engine.ccall('trapdoor_init','void',[],[]);
 })();
 return loading;
}
async function raw(prefix,allowed,game){
 await loadEngine();
 latest=null;completed=null;
 if(allowed?.length)engine.ccall('trapdoor_search_allowed','void',['string','number','string'],[prefix.join(' '),NODES,allowed.join(' ')]);
 else engine.ccall('trapdoor_search','void',['string','number'],[prefix.join(' '),NODES]);
 for(let i=0;i<80&&!completed;i++)await new Promise(r=>setTimeout(r,15));
 if(!variant||!completed)throw Error('The pinned Trapdoor engine did not return a move.');
 if(allowed?.length&&!allowed.includes(completed))throw Error('The engine returned a move outside the review request.');
 if(!latest||latest.pv[0]!==completed)return null;
 const line=R.line(game,latest.pv,6);
 if(!line?.length)return null;
 return {...latest,san:line.map(m=>m.san)};
}
async function analyze(index) {
 const {moves}=validated, prefix=moves.slice(0,index), g=R.replay(prefix);
 const played=moves[index], legal=g.moves(), playedMove=legal.find(m=>m.uci===played);
 if(!playedMove)throw Error('The analyzed move is not legal.');
 const best=await raw(prefix,null,g), playedLine=best?.pv[0]===played?best:await raw(prefix,[played],g);
 const after=g.clone();after.move(played);
 // Prefer known terminal referee outcomes for the played move without fabricating a search.
 const terminal=after.result?{kind:'result',value:after.result.winner===null?0:after.result.winner===g.turn()?1:-1}:null;
 const secondAllowed=legal.filter(m=>m.uci!==played).map(m=>m.uci);
 let alt=null,tactic=null;
 if(g.pliesUntilSweep>=2&&g.pliesUntilSweep<=4&&playedMove.piece!=='k'&&best?.pv[0]===played&&secondAllowed.length){
   alt=await raw(prefix,secondAllowed,g);
   tactic=R.tactic(g,played,best,alt);
 }
 return {index,side:g.turn(),played:playedMove.san,uci:played,best,playedLine,terminal,tactic,alternate:alt,drop:after.isSwept&&!g.isSwept};
}
self.onmessage=async({data})=>{
 try {
  if(data?.type==='init'){
   if(validated)throw Error('Use a fresh review worker for another game.');
   validated=R.validate(data.game);
   post({type:'ready',engine:{commit:TAG,sha256:SHA,nodes:NODES}});
   return;
  }
  if(data?.type!=='move'||!validated||pending||!Number.isInteger(data.index)||data.index<0||data.index>=validated.moves.length)throw Error('Invalid analysis request.');
  pending=true;
  try{post({type:'move',row:await analyze(data.index)});}finally{pending=false;}
 }catch(e){post({type:'error',index:data?.index,error:e.message||'Analysis failed.'});}
};
