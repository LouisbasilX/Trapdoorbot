import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {Worker as NodeWorker} from 'node:worker_threads';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
const publicDir=resolve(process.argv[2]||'release/build/public');
const workerPath=resolve(process.argv[3]||'../traproom-release/dist/server/index.js');
const schema=resolve(process.argv[4]||'../traproom-release/drizzle/0001_trapdoor_rooms.sql');
const worker=(await import(pathToFileURL(workerPath))).default;
const db=new DatabaseSync(':memory:');db.exec(readFileSync(schema,'utf8'));
const env={DB:{prepare(sql){const p=db.prepare(sql);return {bind:(...args)=>({first:async()=>p.get(...args)??null,run:async()=>({meta:{changes:p.run(...args).changes}})})};}}};
const disk=f=>readFileSync(resolve(publicDir,f),'utf8');
const manifest=JSON.parse(disk('engine-catalog.json'));
const refs=[...new Map(manifest.map(p=>[p.ref,{name:p.ref,sha:p.verifiedEquivalentHeads?.[0]||p.commit}])).values()];
const origin='https://test.trapdoor.example';
const contexts=[];
const wait=async(f)=>{let deadline=Date.now()+9000;while(!f()){if(Date.now()>deadline)throw Error('Timed out: '+f);await new Promise(r=>setTimeout(r,50));}};
let branchResult={status:'confirmed',refs};
function setup(fragment=''){
 const dom=new JSDOM(disk('index.html'),{runScripts:'outside-only',pretendToBeVisual:true,url:origin+'/'+fragment});
 contexts.push(dom);
 const win=dom.window; Object.defineProperty(win,'crossOriginIsolated',{value:true});
 let log=null,clipboard='';
 const interval=win.setInterval.bind(win); let refresh;
 win.setInterval=(f,ms)=>ms>=60000?(refresh=f,0):interval(f,Math.min(ms,160));
 Object.defineProperty(win.navigator,'clipboard',{value:{writeText:async v=>{clipboard=v;}}});
 win.Blob=Blob;
 win.URL.createObjectURL=blob=>{log=blob;return 'blob:test';};
 win.URL.revokeObjectURL=()=>{};
 win.HTMLAnchorElement.prototype.click=function(){};
 win.fetch=async(input,options={})=>{
  const url=new URL(input,win.location.href);
  if(url.pathname==='/engine-catalog.json')return Response.json(manifest);
  if(url.pathname==='/api/engine-refs')return Response.json(branchResult);
  // The real room Worker is used for both sessions. No sandbox/browser automation.
  const {signal,...init}=options;
  return worker.fetch(new Request(url,init),env);
 };
 const active=new Set();
 const RealWorker=class{
  postMessage({profile,moves,nodes}){
   assert(profile?.id!=='adaptive','This test expects a compiled branch engine');
   const entry=resolve(publicDir,profile.entry);
   const source=`
   const {parentPort,workerData}=require('node:worker_threads');
   const {entry,moves,nodes}=workerData;
   (async()=>{
    let move=null;
    const engine=await require(entry)({print(line){if(/^bestmove /.test(line))move=line.split(' ')[1];}});
    engine.ccall('trapdoor_init','void',[],[]);
    engine.ccall('trapdoor_search','void',['string','number'],[moves.join(' '),nodes]);
    for(let i=0;!move&&i<75;i++)await new Promise(r=>setTimeout(r,16));
    parentPort.postMessage({move,error:move?null:'No engine move'});
   })().catch(e=>parentPort.postMessage({error:e.message}));`;
   const w=new NodeWorker(source,{eval:true,workerData:{entry,moves,nodes}});this.w=w;active.add(w);
   w.on('message',data=>this.onmessage?.({data}));w.on('error',e=>this.onerror?.(e));w.on('exit',()=>active.delete(w));
  }
  terminate(){this.w?.terminate();}
 };
 win.Worker=RealWorker;
 win.eval(disk('core.js'));win.eval(disk('engine-refs.js'));win.eval(disk('ui-helpers.js')+'\nwindow.TrapdoorUi=TrapdoorUi;');win.eval(disk('client.js'));
 const get=id=>win.document.getElementById(id);
 const tile=s=>win.document.querySelector('[data-square='+s+']');
 const click=(id)=>get(id).click();
 const input=(id,value)=>{get(id).value=value;get(id).dispatchEvent(new win.Event('change',{bubbles:true}));};
 const ply=()=>+get('board').dataset.ply;
 const close=()=>{for(const w of active)w.terminate();win.close();};
 return {win,get,tile,click,input,ply,close,refresh:()=>refresh(),inspect:()=>({log,clipboard})};
}

const hosts=[];
try{
 const a=setup();hosts.push(a);
 await wait(()=>a.get('solo-engine').value==='tuned-safety');
 for(const id of ['solo-engine','hint-engine','white-engine','black-engine']){
  assert.deepEqual(Array.from(a.get(id).options).map(o=>o.textContent),['Main','Branch 2']);
 }
 a.tile('e2').click();a.tile('e4').click();
 await wait(()=>a.ply()===2);
 a.click('hint');
 await wait(()=>a.get('status').textContent.includes('suggests'));
 assert.match(a.get('status').textContent,/Branch 2/);
 a.click('export');
 const solo=JSON.parse(await a.inspect().log.text());
 assert.equal(solo.ply,2);
 assert.equal(solo.observedEngineActions[0].sourceCommit,manifest.find(x=>x.id==='tuned').commit);
 assert.equal(solo.observedEngineActions.some(x=>x.purpose==='hint'),true);
 assert.equal('token' in solo,false);

 a.input('board-style','oak');a.input('piece-style','tiles');
 assert.equal(a.get('board').dataset.theme,'oak');
 assert.equal(a.get('board').dataset.pieces,'tiles');
 assert(a.win.document.querySelector('.square img[src$=".svg"]'));
 assert.deepEqual(JSON.parse(a.win.localStorage.getItem('trapdoor-look-v1')),{board:'oak',pieces:'tiles'});

 a.click('tab-friend');
 a.get('consent').checked=true;a.click('create-friend');
 await wait(()=>a.get('room-code').textContent.length===16);
 assert.match(a.get('room-code').textContent,/^[2-9A-HJ-NP-Z]{16}$/);
 a.click('copy');await wait(()=>a.inspect().clipboard.includes('#room='));
 const invite=new URL(a.inspect().clipboard);
 assert.equal(invite.search,'');
 const b=setup(invite.hash);hosts.push(b);
 await wait(()=>b.get('join-code').value.length===16);
 b.get('consent').checked=true;b.click('join');
 await wait(()=>!b.get('room-pane').hidden&&!a.tile('e2').disabled);
 a.tile('e2').click();a.tile('e4').click();
 await wait(()=>b.ply()===1);
 b.tile('e7').click();b.tile('e5').click();
 await wait(()=>a.ply()===2);
 assert.equal(a.get('moves').textContent,b.get('moves').textContent);
 assert.equal(a.get('room-hint').hidden,false);
 a.click('room-hint');await wait(()=>a.get('status').textContent.includes('suggests'));
 a.click('export');
 const human=JSON.parse(await a.inspect().log.text());
 assert.deepEqual(human.moves,['e2e4','e7e5']);
 assert(!JSON.stringify(human).includes(a.get('room-code').textContent));

 a.click('leave');b.click('leave');
 a.click('tab-watch');a.input('white-engine','tuned-safety');a.input('black-engine','tuned-safety');a.click('watch-live');
 await wait(()=>!a.get('room-pane').hidden);
 a.click('copy');await wait(()=>a.inspect().clipboard.endsWith(a.get('room-code').textContent));
 const view=setup(new URL(a.inspect().clipboard).hash);hosts.push(view);
 await wait(()=>view.get('join-code').value.length===16);
 view.click('join');await wait(()=>view.get('room-label').textContent==='Watching live');
 await wait(()=>view.ply()>=3);
 a.click('watch-pause');await wait(()=>a.ply()===view.ply());
 assert.equal(a.get('moves').textContent,view.get('moves').textContent);
 assert(view.tile('e2').disabled);
 assert.match(view.get('room-summary').textContent,/Branch 2.*Branch 2/);

 branchResult={status:'unavailable',refs:[]};await view.refresh();
 assert(view.win.document.querySelector('#white-engine option[value=tuned-safety]'));
 assert.match(view.get('network').textContent,/last confirmed/);
 branchResult={status:'confirmed',refs:refs.filter(x=>x.name==='main')};await view.refresh();
 assert.equal(view.win.document.querySelector('#white-engine option[value=tuned-safety]'),null);
 assert(view.get('archive').querySelector('a[href="./replays/take-03.html"]'));
 branchResult={status:'confirmed',refs:[{name:'other',sha:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}]};await view.refresh();
 assert.equal(view.get('solo-engine').options.length,0);
 assert.equal(view.get('solo-engine').disabled,true);
 assert.equal(view.get('new').disabled,true);
 console.log('UI + actual room Worker + native-compiled WASM: Tuned move/hint, token-free export, locally saved style, two-seat game, genuine mirror spectator sync, and branch outage/deletion behavior passed.');
}catch(e){for(const a of hosts)console.error(a.get('status')?.textContent);throw e;}finally{for(const a of hosts)a.close();db.close();}
