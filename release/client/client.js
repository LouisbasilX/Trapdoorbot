'use strict';
const {TrapdoorGame,isRimSquare}=requireTrap('./trapdoorRules');
const $=id=>document.getElementById(id);
const PIECES={wp:'♙',wn:'♘',wb:'♗',wr:'♖',wq:'♕',wk:'♔',bp:'♟',bn:'♞',bb:'♝',br:'♜',bq:'♛',bk:'♚'};
const PT={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const ADAPTIVE={id:'adaptive',name:'Adaptive browser bot',commit:null,available:true,kind:'adaptive'};
let manifest=[ADAPTIVE], confirmed=null, catalogFresh=false, currentCatalog=[ADAPTIVE];
let mode='solo', game=new TrapdoorGame(), room=null, selected=null, hint=null, status='', flipped=false;
let busy=false, task=null, action=0, auto=null, localWatch=null, paused=true;
let engineLog=[];
const pref={};
let looks={board:'sage',pieces:'classic'};
try {
  const p=JSON.parse(localStorage.getItem('trapdoor-look-v1')||'null');
  if(p&&['sage','slate','oak'].includes(p.board)&&['classic','tiles'].includes(p.pieces))looks=p;
}catch{}
$('board-style').value=looks.board;$('piece-style').value=looks.pieces;
$('board-style').onchange=$('piece-style').onchange=()=>{
  looks={board:$('board-style').value,pieces:$('piece-style').value};
  try{localStorage.setItem('trapdoor-look-v1',JSON.stringify(looks));}catch{}
  render();
};
const moves=()=>game.historyVerbose().map(m=>m.uci);
const cleanCode=value=>value.trim().replace(/[- ]/g,'').toUpperCase();
const validCode=code=>/^[2-9A-HJ-NP-Z]{16}$/.test(code);
const nowCode=()=>cleanCode(new URLSearchParams(location.hash.slice(1)).get('room')||'');
const colorName=c=>c==='w'?'White':'Black';
const known=id=>manifest.find(x=>x.id===id);
const live=id=>currentCatalog.find(x=>x.id===id&&x.available);
const over=()=>room?.state?.result || game.result;
const startupLink=nowCode();
function selectValue(id){return $(id).value;}
function report(message){status=message;render();}
function cancelSearch(){
  action++;
  if(task){task.worker.terminate();clearTimeout(task.timer);task=null;}
  clearTimeout(auto);auto=null;busy=false;
}
function buildGame(history) {
  const g=new TrapdoorGame();
  if(!Array.isArray(history)||history.length>400) throw Error('Invalid room move list.');
  for(const uci of history) {
    if(typeof uci!=='string'||! /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)||!g.move(uci))
      throw Error('Room history did not replay through the rules.');
  }
  return g;
}
function installSnapshot(next) {
  if (!room || !next || !Number.isSafeInteger(next.version)) return;
  if(room.state?.version>=next.version) return;
  const same=room.state && Array.isArray(next.moves) && moves().join(' ')===next.moves.join(' ');
  if(!same){cancelSearch();game=buildGame(next.moves);selected=null;hint=null;}
  room.state=next;report(''); schedule();
}
function isMyTurn(){
  if(over()||busy||mode==='archive')return false;
  if(room) return room.state?.mode==='human' && room.state.phase==='active' && ['w','b'].includes(room.role) && room.role===game.turn();
  return mode==='solo' && selectValue('side')===game.turn();
}
function drawBoard() {
  const board=$('board'); board.replaceChildren();board.dataset.ply=String(game.ply);board.dataset.theme=looks.board;
  const rows=game.board(), active=isMyTurn();
  const valid=new Set(selected?game.moves({square:selected}).map(m=>m.to):[]);
  const last=game.historyVerbose().at(-1);
  const automaticFlip=room?.state?.mode==='human'?room.role==='b':mode==='solo'&&selectValue('side')==='b';
  const view=Boolean(automaticFlip)!==flipped;
  const tiles=[];
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const ri=view?7-r:r, fi=view?7-f:f, sq=String.fromCharCode(97+fi)+(8-ri), p=rows[ri][fi];
    const off=game.isSwept&&isRimSquare(sq), btn=document.createElement('button');
    btn.type='button';btn.dataset.square=sq;
    btn.className='square'+((ri+fi)%2?' dark':'')+(off?' rim':'')+(sq===selected?' selected':'')+
        (sq===last?.to||sq===last?.from?' last':'')+(valid.has(sq)?' target':'')+
        (sq===hint?.slice(0,2)?' hint-from':sq===hint?.slice(2,4)?' hint-to':'')+
        (p?p.color==='w'?' white':' black':'');
    btn.disabled=!active||off;
    btn.setAttribute('aria-label',p?colorName(p.color)+' '+PT[p.type]+' on '+sq:sq);
    if(p&&looks.pieces==='tiles'){const t=document.createElement('em');t.textContent=p.type.toUpperCase();btn.append(t);}else if(p)btn.append(PIECES[p.color+p.type]);
    if(r===7||f===0){const l=document.createElement('span');l.textContent=r===7&&f===0?sq:r===7?sq[0]:sq[1];btn.append(l);}
    btn.onclick=()=>clickSquare(sq);
    tiles.push(btn);
  }
  board.replaceChildren(...tiles);
}
function render() {
  $('phase').textContent=game.isSwept?'6×6 · rim dropped':'8×8 · '+game.pliesUntilSweep+(game.pliesUntilSweep===1?' ply':' plies')+' to drop';
  $('status').textContent=status || over()?.reason || (
    room?.state?.phase==='waiting'?'Waiting for your friend…':
    busy?'Engine is thinking…':
    room?.state?.mode==='watch'&&room.role==='spectator'?colorName(game.turn())+' to move · live spectator':
    mode==='watch'&&paused?'Watch mode paused.':
    colorName(game.turn())+' to move'+(game.isCheck()?' · Check':''));
  const latestGuard=engineLog.filter(x=>x.purpose==='move').at(-1);
  $('guard-marker').hidden=!(latestGuard?.guard?.changed&&latestGuard.ply===game.ply-1);
  if(!$('guard-marker').hidden)$('guard-marker').textContent='King safety applied · '+latestGuard.uci.slice(0,2)+' → '+latestGuard.uci.slice(2,4);
  $('moves').replaceChildren(...game.historyVerbose().slice(-22).map(m=>{const s=document.createElement('span');s.textContent=m.san;return s;}));
  for(const id of ['solo','friend','watch','archive']) {
    $(id).hidden=id!==mode || (id==='friend'&&room);
    $('tab-'+id).toggleAttribute('aria-current',id===mode);
    if(id===mode)$('tab-'+id).setAttribute('aria-current','page');
  }
  $('room-pane').hidden=!room;
  if(room) {
    $('room-code').textContent=room.code;
    $('room-label').textContent=room.state.mode==='watch'?
      room.role==='spectator'?'Watching live':'Hosting a live duel':colorName(room.role)+' seat';
    const white=known(room.state.whiteEngine),black=known(room.state.blackEngine);
    const engineLabel=(engine,id,sha)=>(engine?.name||id||'Unknown engine')+(sha?' @ '+sha.slice(0,7):'');
    $('room-summary').textContent=room.state.mode==='watch'?engineLabel(white,room.state.whiteEngine,room.state.whiteEngineCommit)+' vs '+engineLabel(black,room.state.blackEngine,room.state.blackEngineCommit):
      room.state.hints?'Both players allowed practice hints.':'Hints are off. Both players must opt in to enable them.';
  }
  $('hint').disabled=mode!=='solo'||!isMyTurn();
  $('room-hint').hidden=!(room?.state?.mode==='human'&&room.state.hints);
  $('room-hint').disabled=!isMyTurn();
  $('watch-pause').hidden=!(mode==='watch'&&(localWatch||room?.state.mode==='watch'&&room.role!=='spectator'));
  $('watch-pause').textContent=paused?'Resume':'Pause';
  $('solo-info').textContent=describe(known(selectValue('solo-engine')));
  $('watch-info').textContent='Each move uses the same fixed node budget for the selected engines. Shared moves are checked by the room rules.';
  drawBoard();
}
function describe(profile){return profile?.guard?'Opt-in experimental evacuation guard. Its results are not included in the raw 750/42 benchmark.':profile?profile.kind==='adaptive'?'Independent heuristic. Not a benchmarked Stockfish branch.':profile.name+' · pinned '+profile.commit.slice(0,7)+'. '+(profile.kind==='legacy'?'Committed browser engine.':'Exact source-derived WASM; 4,096 nodes per move.'):'';}
function setMode(next, sync=false) {
  if(!sync&&room && next!==mode){report('Leave the room before switching modes.');return;}
  mode=next;status='';selected=null;hint=null;
  if(!sync){cancelSearch();paused=true;localWatch=null;engineLog=[];if(next==='solo')game=new TrapdoorGame();}
  render();
}
function updateCatalog() {
  currentCatalog=manifest.map(profile=>{
    if(profile.kind==='adaptive')return {...profile,available:true};
    if(!profile.available)return {...profile,available:false};
    if(!crossOriginIsolated) return {...profile,available:false,why:'this host lacks secure engine headers'};
    if(confirmed) {
      const sha=confirmed.get(profile.ref);
      if(!sha)return null; // verified deleted or absent: archive only
      if(sha!==profile.commit&&!profile.verifiedEquivalentHeads?.includes(sha))return {...profile,available:false,why:'branch changed; rebuild required'};
    }
    return profile;
  }).filter(Boolean);
  for(const id of ['solo-engine','white-engine','black-engine','hint-engine']){
    const el=$(id), old=pref[id];
    el.replaceChildren(...currentCatalog.map(p=>{
      const o=document.createElement('option');o.value=p.id;o.disabled=!p.available;
      o.textContent=p.name+(p.why?' ('+p.why+')':'');return o;
    }));
    const proposed=id==='white-engine'?'baseline':'tuned';
    el.value=live(old)?old:live(proposed)?proposed:live('baseline')?'baseline':'adaptive';
    el.onchange=()=>{pref[id]=el.value;render();};
  }
  $('engine-source').replaceChildren(...manifest.filter(x=>x.source).map(p=>{
    const a=document.createElement('a');a.href=p.source;a.textContent=p.name+' corresponding source';a.download='';const item=document.createElement('p');item.append(a);return item;
  }));
  $('network').textContent=catalogFresh?'GitHub refs verified':confirmed?'Using last confirmed refs':'Pinned engines · GitHub not verified';
  render();
}
async function refreshCatalog(first=false) {
  if(first){
    try {const m=await (await fetch('./engine-catalog.json',{cache:'no-cache'})).json();if(Array.isArray(m))manifest=[...m.filter(k=>k.id!=='adaptive'&&/^[a-f0-9]{40}$/.test(k.commit)),ADAPTIVE];} catch{}
  }
  const result=await TrapdoorRefs.confirmed();
  catalogFresh=result.fresh;
  if(result.mapping)confirmed=result.mapping;
  updateCatalog();
}
function chooseWorker(profile) {
  if (!profile) throw Error('This engine artifact is not available.');
  if (profile.kind!=='adaptive' && !crossOriginIsolated) throw Error('Browser engine isolation is unavailable on this host.');
  return new Worker('./engine-worker.js');
}
function search(profile, callback, purpose='move') {
  if(busy||over())return;
  cancelSearch();
  const seq=action, pos=moves(), fen=game.fen();
  let worker;
  try{worker=chooseWorker(profile);}catch(e){report(e.message);paused=true;return;}
  busy=true;render();
  function finish(move,error,guard){
    if (seq!==action)return;
    cancelSearch();
    if(error){paused=true;report(error);return;}
    if(!game.moves().some(m=>m.uci===move)){paused=true;report('The selected engine did not return a legal move.');return;}
    engineLog.push({purpose,ply:game.ply,uci:move,id:profile.id,sourceCommit:profile.commit,artifactSHA256:profile.sha256?.['stockfish.wasm']??null,preset:preset(profile.id),guard:guard||null,nodes:profile.kind==='adaptive'?null:4096});
    callback(move);
  }
  task={worker,timer:setTimeout(()=>finish(null,'The selected engine timed out. It was not substituted with a different engine.'),18000)};
  worker.onmessage=e=>finish(e.data.move,e.data.error,e.data.guard);
  worker.onerror=()=>finish(null,'Could not start the selected engine. Try another engine.');
  worker.postMessage({profile,moves:pos,fen,nodes:4096});
}
function schedule(){
  clearTimeout(auto);auto=null;
  if(over()||busy)return;
  if(room?.state?.mode==='human')return;
  if(mode==='solo'&&!room && game.turn()!==selectValue('side')) {
    const profile=live(selectValue('solo-engine'));
    auto=setTimeout(()=>search(profile,async uci=>commit(uci)),180);
  }
  if(mode==='watch'&&!paused && (localWatch||room?.state?.mode==='watch'&&room.role==='w')){
    const cfg=room?.state||localWatch, id=game.turn()==='w'?cfg.whiteEngine:cfg.blackEngine;
    const sha=game.turn()==='w'?cfg.whiteEngineCommit:cfg.blackEngineCommit;
    const profile=known(id);
    if(!profile?.available||profile.commit!==sha){paused=true;report('The pinned engine artifact for this room is not installed.');return;}
    auto=setTimeout(()=>search(profile,async uci=>commit(uci)),440);
  }
}
async function request(path,method='GET',payload,seat) {
  const headers={};
  if(payload!==undefined)headers['content-type']='application/json';
  if(seat){headers.authorization='Bearer '+seat.token;headers['x-room-code']=seat.code;}
  let response;
  try{response=await fetch('./api/rooms'+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(10000),referrerPolicy:'no-referrer'});}
  catch {throw Error('Could not reach the room server. Check your connection and retry.');}
  let data={};try{data=await response.json();}catch{}
  if(!response.ok)throw Object.assign(Error(data.error||'Remote rooms are not available on this host.'),{state:data.state,code:response.status});
  return data;
}
function updateHash(code){
  const u=new URL(location.href); u.hash=code?'room='+encodeURIComponent(code):'';
  history.replaceState(null,'',u);
}
function storeSeat(){
  if(!room)return;
  try {sessionStorage.setItem('trapdoor-seat-'+room.code,JSON.stringify({code:room.code,role:room.role,token:room.token}));}catch{}
}
function accept(response){
  if(!response?.room||!response?.token||!response?.state)throw Error('Invalid room reply.');
  const g=buildGame(response.state.moves);
  cancelSearch();engineLog=[];room={code:response.room,role:response.role,token:response.token,state:response.state};
  game=g;paused=true;setMode(response.state.mode==='watch'?'watch':'friend',true);
  storeSeat();updateHash(room.code);
  if(response.state.mode==='watch'&&room.role==='w'){paused=false;schedule();}
}
async function createFriend(){
  if(room)return;
  $('create-friend').disabled=true;
  try{accept(await request('','POST',{mode:'human',hints:$('consent').checked}));}
  catch(e){report(e.message);}
  finally{$('create-friend').disabled=false;}
}
async function join(){
  if(room)return;
  const code=cleanCode($('join-code').value);
  if(!validCode(code)){report('Enter a valid room code.');return;}
  $('join').disabled=true;
  try{accept(await request('/join','POST',{room:code,hints:$('consent').checked}));}
  catch(e){report(e.message);}
  finally{$('join').disabled=false;}
}
let pollBusy=false,submitBusy=false;
async function poll(){
  if(!room||document.hidden||pollBusy||submitBusy)return;
  const seat=room;pollBusy=true;
  try{const x=await request('','GET',undefined,seat);if(room===seat)installSnapshot(x.state);}
  catch(e){
    if(room!==seat)return;
    if([401,403,404,410].includes(e.code)){leave();report('This room is closed, expired, or no longer accessible.');}
    else report(e.message);
  }finally{pollBusy=false;}
}
async function commit(uci){
  if(!game.moves().some(m=>m.uci===uci))return;
  if(!room){game.move(uci);selected=null;hint=null;report('');schedule();return;}
  if(submitBusy)return;
  const seat=room, ver=room.state.version;
  submitBusy=true;busy=true;render();
  try{const x=await request('/moves','POST',{uci,version:ver},seat);if(room===seat)installSnapshot(x.state);}
  catch(e){if(room===seat){if(e.state)installSnapshot(e.state);paused=true;report(e.message);}}
  finally{submitBusy=false;busy=false;render();schedule();}
}
function clickSquare(sq){
  if(!isMyTurn())return;
  const legal=selected&&game.moves({square:selected}).find(m=>m.to===sq&&(!m.promotion||m.promotion===selectValue('promotion')));
  selected=legal?null:game.get(sq)?.color===game.turn()?sq:null;
  if(legal){void commit(legal.uci);return;}
  render();$('board').querySelector('[data-square="'+sq+'"]')?.focus();
}
function getHint(){
  if(!isMyTurn()||!(mode==='solo'&&!room||room?.state?.mode==='human'&&room.state.hints))return;
  const p=live(selectValue('hint-engine'));
  search(p,move=>{hint=move;report(p.name+' suggests '+move.slice(0,2)+' → '+move.slice(2,4)+'.');},'hint');
}
function duelConfig(){
  const w=live(selectValue('white-engine')),b=live(selectValue('black-engine'));
  if(!w||!b)throw Error('Select two available engines.');
  return {mode:'watch',whiteEngine:w.id,blackEngine:b.id,whiteEngineCommit:w.commit,blackEngineCommit:b.commit};
}
async function watch(remote){
  if(room)return;
  try {
    const cfg=duelConfig();
    if(remote){$('watch-live').disabled=true;accept(await request('','POST',cfg));}
    else {cancelSearch();localWatch=cfg;engineLog=[];game=new TrapdoorGame();paused=false;render();schedule();}
  }catch(e){report(e.message);}
  finally{$('watch-live').disabled=false;}
}
function leave(){
  if(room){try{sessionStorage.removeItem('trapdoor-seat-'+room.code);}catch{}}
  cancelSearch();room=null;localWatch=null;engineLog=[];paused=true;game=new TrapdoorGame();updateHash('');render();
}
function preset(id){return id==='tuned-safety'?{kingUrgency:750,rimMaterial:42,guard:'king-safety-v1'}:id==='tuned'?{kingUrgency:750,rimMaterial:42}:id==='baseline'?{kingUrgency:0,rimMaterial:0}:null;}
$('export').onclick=()=>{
  // Deliberately omit room code, tokens, requests, seat identities, or device details.
  const cfg=room?.state?.mode==='watch'?room.state:localWatch;
  const branch=(id,commit)=>id?{id,sourceCommit:commit,preset:preset(id)}:null;
  const data={variant:'trapdoor-24',rulePhase:game.isSwept?'6x6':'8x8',mode,
    ply:game.ply,fen:game.fen(),moves:moves(),san:game.history(),result:over()||null,
    engines:cfg?{white:branch(cfg.whiteEngine,cfg.whiteEngineCommit),black:branch(cfg.blackEngine,cfg.blackEngineCommit)}:null,
    observedEngineActions:engineLog};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='trapdoor-game.json';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
for(const tab of document.querySelectorAll('[data-mode]'))tab.onclick=()=>setMode(tab.dataset.mode);
$('new').onclick=()=>{if(room)return;cancelSearch();hint=null;selected=null;engineLog=[];game=new TrapdoorGame();report('');schedule();};
$('side').onchange=$('new').onclick;
$('hint').onclick=$('room-hint').onclick=getHint;
$('create-friend').onclick=createFriend;$('join').onclick=join;
$('join-code').onkeydown=e=>{if(e.key==='Enter')join();};
$('watch-local').onclick=()=>watch(false);$('watch-live').onclick=()=>watch(true);
$('watch-pause').onclick=()=>{paused=!paused;if(paused)cancelSearch();report('');if(!paused)schedule();};
$('copy').onclick=async()=>{
  if(!room)return;
  const u=new URL(location.href);u.hash='room='+room.code;
  try{await navigator.clipboard.writeText(u.href);report('Invite link copied.');}
  catch{report('Copy the room code shown above to invite your friend.');}
};
$('leave').onclick=leave;
$('flip').onclick=()=>{flipped=!flipped;render();};
setInterval(poll,1700);setInterval(()=>refreshCatalog(),60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
updateCatalog();
refreshCatalog(true);
if (startupLink&&validCode(startupLink)) {
  setMode('friend');$('join-code').value=startupLink;
  let saved;try{saved=JSON.parse(sessionStorage.getItem('trapdoor-seat-'+startupLink)||'null');}catch{}
  if(saved?.code===startupLink&&saved.token)request('','GET',undefined,saved).then(x=>accept({...saved,room:saved.code,state:x.state})).catch(()=>report('Invite ready. Choose Join to enter your room.'));
  else report('Invite ready. Choose Join to take the other seat or watch.');
}
