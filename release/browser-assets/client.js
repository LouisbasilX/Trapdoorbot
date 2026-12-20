'use strict';
const {TrapdoorGame,isRimSquare}=requireTrap('./trapdoorRules');
const $=id=>document.getElementById(id);
const {dropCountdown}=TrapdoorUi;
const PT={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const PICKS=[['baseline','Main'],['tuned-safety','Branch 2']];
const pickName=id=>PICKS.find(([key])=>id===key)?.[1];
let manifest=[], confirmed=null, catalogFresh=false, currentCatalog=[];
let mode='solo', game=new TrapdoorGame(), room=null, selected=null, hint=null, status='', flipped=false;
let busy=false, task=null, action=0, auto=null, localWatch=null, paused=true;
let engineLog=[], reviewPly=null, ratingConsent=null;
let anonymousPlayer=null, playerSetup=null, roomClock=null;
const PLAYER_KEY='trapdoor-local-player-v1';
try{ const saved=localStorage.getItem(PLAYER_KEY);if(saved&&/^[A-Za-z0-9_.~-]{16,200}$/.test(saved))anonymousPlayer=saved; }catch{}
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
const known=id=>{const profile=manifest.find(x=>x.id===id);return profile&&{...profile,name:pickName(id)||profile.name};};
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
  if(room.state?.version>next.version)return;
  if(room.state?.version===next.version){if(next.clock?.serverNow>(roomClock?.serverNow??0))syncClock(next);return;}
  const same=room.state && Array.isArray(next.moves) && moves().join(' ')===next.moves.join(' ');
  if(!same){cancelSearch();game=buildGame(next.moves);selected=null;hint=null;}
  room.state=next;syncClock(next);report(''); schedule();
}
function isMyTurn(){
  if(over()||busy||reviewPly!==null||mode==='archive')return false;
  if(room) return room.state?.mode==='human' && room.state.phase==='active' && ['w','b'].includes(room.role) && room.role===game.turn();
  return mode==='solo' && !!live(selectValue('solo-engine')) && selectValue('side')===game.turn();
}
function drawBoard(display) {
  const board=$('board'); board.replaceChildren();board.dataset.ply=String(game.ply);board.dataset.viewPly=String(display.ply);board.dataset.swept=String(display.isSwept);board.dataset.theme=looks.board;board.dataset.pieces=looks.pieces;
  const rows=display.board(), active=isMyTurn();
  const valid=new Set(selected?game.moves({square:selected}).map(m=>m.to):[]);
  const last=display.historyVerbose().at(-1);
  const automaticFlip=room?.state?.mode==='human'?room.role==='b':mode==='solo'&&selectValue('side')==='b';
  const view=Boolean(automaticFlip)!==flipped;
  const tiles=[];
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const ri=view?7-r:r, fi=view?7-f:f, sq=String.fromCharCode(97+fi)+(8-ri), p=rows[ri][fi];
    const off=display.isSwept&&isRimSquare(sq), btn=document.createElement('button');
    btn.type='button';btn.dataset.square=sq;
    btn.className='square'+((ri+fi)%2?' dark':' light')+(off?' rim':'')+(sq===selected?' selected':'')+
        (sq===last?.to||sq===last?.from?' last':'')+(valid.has(sq)?' target':'')+
        (sq===hint?.slice(0,2)?' hint-from':sq===hint?.slice(2,4)?' hint-to':'')+
        (p?p.color==='w'?' white':' black':'');
    btn.disabled=!active||off;
    btn.setAttribute('aria-label',p?colorName(p.color)+' '+PT[p.type]+' on '+sq:sq);
    if(p){
      const img=document.createElement('img');img.className='piece';img.src='./pieces/'+p.color+p.type+'.svg';
      img.alt='';img.draggable=false;btn.append(img);
    }
    const coord=(kind,value)=>{const tag=document.createElement('span');tag.className='coordinate '+kind;tag.textContent=value;btn.append(tag);};
    if(f===0) coord('rank',sq[1]);
    if(r===7) coord('file',sq[0]);
    btn.onclick=()=>clickSquare(sq);
    tiles.push(btn);
  }
  board.replaceChildren(...tiles);
}
function jumpTo(target){
  const tail=game.ply;
  reviewPly=Math.min(tail,Math.max(0,target));
  if(reviewPly===tail)reviewPly=null;
  selected=null;hint=null;
  render();
}
function renderBook(){
  const history=game.historyVerbose(), index=reviewPly??game.ply;
  const book=$('moves'), scroll=book.scrollTop;
  const rows=[];
  for(let i=0;i<history.length;i+=2){
    const row=document.createElement('div');row.className='move-row';
    const number=document.createElement('span');number.className='move-number';number.textContent=(i/2+1)+'.';row.append(number);
    for(let j=i;j<i+2;j++){
      const b=document.createElement('button');b.type='button';b.disabled=!history[j];
      if(history[j]){
        b.textContent=history[j].san;b.onclick=()=>jumpTo(j+1);
        if(j+1===index){b.className='current';b.setAttribute('aria-current','step');}
        b.setAttribute('aria-label',(i/2+1)+'. '+colorName(j%2?'b':'w')+' '+history[j].san);
      }
      row.append(b);
    }
    rows.push(row);
  }
  if(!rows.length){const empty=document.createElement('p');empty.textContent='Your moves will appear here.';rows.push(empty);}
  book.replaceChildren(...rows);
  const active=book.querySelector('.current')?.parentElement;
  book.scrollTop=active?Math.max(0,active.offsetTop-book.offsetTop-book.clientHeight+active.offsetHeight):scroll;
  $('move-count').textContent=history.length?history.length+' '+(history.length===1?'turn played':'turns played'):'No moves yet';
  $('back-move').disabled=index===0;
  $('forward-move').disabled=index===game.ply;
  $('live-position').hidden=reviewPly===null;
}
function render() {
  const display=reviewPly===null?game:buildGame(moves().slice(0,reviewPly));
  const player=room?.state?.mode==='human'?room.role:mode==='solo'?selectValue('side'):null;
  const end=reviewPly===null?over():display.result;
  const phase=dropCountdown(display.ply,display.turn(),player,!!end,display.isSwept);
  for(const id of ['phase','mobile-phase'])$(id).textContent=phase.title;
  for(const id of ['countdown','mobile-countdown'])$(id).textContent=phase.subtitle;
  $('move-number').textContent=Math.floor(display.ply/2)+1;
  $('turn').textContent=end?'':colorName(display.turn());
  $('review-status').hidden=reviewPly===null;
  $('review-status').textContent=reviewPly===null?'':'Reviewing an earlier position. Choose Live to return.';
  $('status').textContent=reviewPly!==null?'Reviewing history':status || end?.reason || (
    room?.state?.phase==='waiting'?'Waiting for your friend…':
    busy?'Engine is thinking…':
    room?.state?.mode==='watch'&&room.role==='spectator'?colorName(game.turn())+' to move · live spectator':
    mode==='watch'&&paused?'Watch mode paused.':
    colorName(game.turn())+' to move'+(game.isCheck()?' · Check':''));
  $('postgame-review').hidden=!(over()&&game.ply>0);
  const latestGuard=engineLog.filter(x=>x.purpose==='move').at(-1);
  $('guard-marker').hidden=!(reviewPly===null&&latestGuard?.guard?.changed&&latestGuard.ply===game.ply-1);
  if(!$('guard-marker').hidden){
    const label=({'force-win-by-drop':'Forced trapdoor win','evade-forced-drop-loss':'Forced loss avoided','avoid-castling':'King safety chose not to castle'})[latestGuard.guard.reason]||'King safety applied';
    $('guard-marker').textContent=label+' · '+latestGuard.uci.slice(0,2)+' → '+latestGuard.uci.slice(2,4);
  }
  renderBook();
  for(const id of ['solo','friend','watch','archive']) {
    $(id).hidden=id!==mode || (id==='friend'&&room);
    $('tab-'+id).toggleAttribute('aria-current',id===mode);
    if(id===mode)$('tab-'+id).setAttribute('aria-current','page');
  }
  $('room-pane').hidden=!room;
  const mayResign=room?.state?.mode==='human'&&room.state.phase==='active'&&!over()&&['w','b'].includes(room.role);
  $('resign-room').hidden=!mayResign;
  if(!mayResign)$('resign-confirm').hidden=true;
  if(room) {
    $('room-code').textContent=room.code;
    $('room-label').textContent=room.state.mode==='watch'?
      room.role==='spectator'?'Watching live':'Hosting a live duel':colorName(room.role)+' seat';
    const white=known(room.state.whiteEngine),black=known(room.state.blackEngine);
    const engineLabel=(engine,id,sha)=>(engine?.name||id||'Unknown engine')+(sha?' @ '+sha.slice(0,7):'');
    $('room-summary').textContent=room.state.mode==='watch'?engineLabel(white,room.state.whiteEngine,room.state.whiteEngineCommit)+' vs '+engineLabel(black,room.state.blackEngine,room.state.blackEngineCommit):
      [room.state.timeControl&&CLOCKS[room.state.timeControl],room.state.rated?'Rated · hints off':room.state.hints?'Practice hints enabled':'Casual · hints off'].filter(Boolean).join(' · ');
  }
  $('hint').disabled=mode!=='solo'||!isMyTurn();
  $('room-hint').hidden=!(room?.state?.mode==='human'&&room.state.hints&&!room.state.rated);
  $('room-hint').disabled=!isMyTurn()||!live(selectValue('hint-engine'));
  $('hint').disabled||=!live(selectValue('hint-engine'));
  $('new').disabled=!live(selectValue('solo-engine'));
  $('watch-local').disabled=$('watch-live').disabled=!live(selectValue('white-engine'))||!live(selectValue('black-engine'));
  $('watch-pause').hidden=!(mode==='watch'&&(localWatch||room?.state.mode==='watch'&&room.role!=='spectator'));
  $('watch-pause').textContent=paused?'Resume':'Pause';
  $('solo-info').textContent=describe(known(selectValue('solo-engine')));
  const strength=live(selectValue('solo-engine'))?.strength;
  $('strength-control').hidden=!strength;
  if(strength)for(const o of $('solo-strength').options){o.disabled=o.value!=='max'&&(+o.value<strength.min||+o.value>strength.max);}
  if($('solo-strength').selectedOptions[0]?.disabled)$('solo-strength').value='max';
  const ratings=room?.state?.players;
  $('room-rating').hidden=!room?.state?.rated;
  if(room?.state?.rated){
    const settled=room.state.rating;
    const label=(who,p,post,delta)=>{
      const number=Number.isSafeInteger(post)?post:p?.rating;
      return who+(Number.isSafeInteger(number)?' '+number+' Elo':'')+(Number.isSafeInteger(delta)?' ('+(delta>=0?'+':'')+delta+')':'');
    };
    $('room-rating').textContent=label('White',ratings?.w,settled?.whiteAfter,settled?.whiteDelta)+' · '+label('Black',ratings?.b,settled?.blackAfter,settled?.blackDelta);
  }
  paintClock();
  $('watch-info').textContent='Each move uses the same fixed node budget for the selected engines. Shared moves are checked by the room rules.';
  const white=selectValue('side')==='w';
  for(const [id,current] of [['play-white',white],['play-black',!white]]){
    $(id).classList.toggle('active',current);$(id).setAttribute('aria-pressed',String(current));
  }

  drawBoard(display);
}
function describe(profile){return profile?.guard?'Branch 2 checks forced traps and king escapes near the drop, and avoids castling when it has another legal move.':profile?'Main uses the original engine logic; humans can castle normally against either model.':'No verified engine is currently available.';}
function setMode(next, sync=false) {
  if(!sync&&room && next!==mode){report('Leave the room before switching modes.');return;}
  mode=next;status='';selected=null;hint=null;reviewPly=null;
  if(!sync){cancelSearch();paused=true;localWatch=null;engineLog=[];if(next==='solo')game=new TrapdoorGame();}
  render();
}
function updateCatalog() {
  currentCatalog=PICKS.map(([id])=>known(id)).filter(Boolean).map(profile=>{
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
    const proposed=id==='white-engine'?'baseline':'tuned-safety';
    el.value=live(old)?old:live(proposed)?proposed:currentCatalog.find(p=>p.available)?.id??'';
    el.disabled=!currentCatalog.some(p=>p.available);
    el.onchange=()=>{pref[id]=el.value;render();};
  }
  $('engine-source').replaceChildren(...manifest.filter(p=>PICKS.some(([id])=>p.id===id)).flatMap(p=>{
    const links=p.source===p.strength?.source?[[p.source,pickName(p.id)+' engine source']]:[[p.source,pickName(p.id)+' full-strength engine source'],[p.strength?.source,pickName(p.id)+' Elo-target engine source']];
    return links.filter(([href])=>href).map(([href,label])=>{
      const a=document.createElement('a');a.href=href;a.textContent=label;a.download='';const item=document.createElement('p');item.append(a);return item;
    });
  }));
  $('network').textContent=catalogFresh?'GitHub refs verified':confirmed?'Using last confirmed refs':'Pinned engines · GitHub not verified';
  render();
}
async function refreshCatalog(first=false) {
  if(first){
    try {const m=await (await fetch('./engine-catalog.json',{cache:'no-cache'})).json();if(Array.isArray(m))manifest=m.filter(k=>/^[a-f0-9]{40}$/.test(k.commit));} catch{}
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
  const useStrength=purpose==='move'&&mode==='solo'&&!room&&Boolean(profile?.strength);
  const strengthElo=useStrength&&selectValue('solo-strength')!=='max'?Number(selectValue('solo-strength')):null;
  const nodes=useStrength&&strengthElo===null?16384:4096;
  let worker;
  try{worker=chooseWorker(profile);}catch(e){report(e.message);paused=true;return;}
  busy=true;render();
  function finish(move,error,guard,actual={}){
    if (seq!==action)return;
    cancelSearch();
    if(error){paused=true;report(error);return;}
    if(!game.moves().some(m=>m.uci===move)){paused=true;report('The selected engine did not return a legal move.');return;}
    engineLog.push({purpose,ply:game.ply,uci:move,id:profile.id,sourceCommit:profile.commit,artifactSHA256:actual.artifactSHA256??profile.sha256?.['stockfish.wasm']??null,preset:preset(profile.id),guard:guard||null,nodes:actual.nodes??nodes,strengthElo:actual.strengthElo??strengthElo});
    callback(move);
  }
  task={worker,timer:setTimeout(()=>finish(null,'The selected engine timed out. It was not substituted with a different engine.'),18000)};
  worker.onmessage=e=>finish(e.data.move,e.data.error,e.data.guard,e.data);
  worker.onerror=()=>finish(null,'Could not start the selected engine. Try another engine.');
  worker.postMessage({profile,moves:pos,fen,nodes,strengthElo});
}
function schedule(){
  clearTimeout(auto);auto=null;
  if(over()||busy)return;
  if(room?.state?.mode==='human')return;
  if(mode==='solo'&&!room && game.turn()!==selectValue('side')) {
    const profile=live(selectValue('solo-engine'));
    if(!profile)return;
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
async function request(path,method='GET',payload,seat,playerToken) {
  const headers={};
  if(payload!==undefined)headers['content-type']='application/json';
  if(seat){headers.authorization='Bearer '+seat.token;headers['x-room-code']=seat.code;}
  if(playerToken)headers['x-player-token']=playerToken;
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
  const g=buildGame(response.state.moves);reviewPly=null;
  cancelSearch();engineLog=[];room={code:response.room,role:response.role,token:response.token,state:response.state};
  game=g;syncClock(response.state);paused=true;setMode(response.state.mode==='watch'?'watch':'friend',true);
  storeSeat();updateHash(room.code);
  if(response.state.mode==='watch'&&room.role==='w'){paused=false;schedule();}
}
const CLOCKS={untimed:'Untimed','1+0':'1 min','3+2':'3 min + 2 sec','5+0':'5 min','5+3':'5 min + 3 sec','10+0':'10 min','15+10':'15 min + 10 sec','30+0':'30 min'};
function syncClock(state){
  const c=state?.clock;
  roomClock=c&&[c.whiteMs,c.blackMs,c.serverNow].every(Number.isFinite)?{...c,received:performance.now()}:null;
  paintClock();
}
function paintClock(){
  const c=roomClock;$('clock-strip').hidden=!c;if(!c)return;
  for(const [side,id,key] of [['w','clock-white','whiteMs'],['b','clock-black','blackMs']]){
    const active=c.running===side&&!room?.state?.result;
    const ms=Math.max(0,c[key]-(active?Math.max(0,performance.now()-c.received):0));
    const seconds=Math.ceil(ms/1000), label=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    if($(id).textContent!==label)$(id).textContent=label;
    $(side==='w'?'clock-w':'clock-b').classList.toggle('clock-active',active);
    $(side==='w'?'clock-w':'clock-b').classList.toggle('clock-low',ms<=10000);
  }
}
async function scoreRequest(path,method='GET',playerToken){
  const headers={};if(playerToken)headers.authorization='Bearer '+playerToken;
  if(method==='POST')headers['content-type']='application/json';
  const res=await fetch('./api/'+path,{method,headers,body:method==='POST'?'{}':undefined,cache:'no-store',signal:AbortSignal.timeout(10000),referrerPolicy:'no-referrer'});
  let data={};try{data=await res.json();}catch{}
  if(!res.ok)throw Object.assign(Error(data.error||'Player Elo is unavailable right now.'),{code:res.status});
  return data;
}
function getPlayer(){
  if(playerSetup)return playerSetup;
  playerSetup=(async()=>{
    if(anonymousPlayer){
      try{await scoreRequest('players','GET',anonymousPlayer);return anonymousPlayer;}
      catch(e){if(e.code!==401&&e.code!==404)throw e;anonymousPlayer=null;}
    }
    const data=await scoreRequest('players','POST');
    if(typeof data.token!=='string'||!/^[A-Za-z0-9_.~-]{16,200}$/.test(data.token))throw Error('The rating identity could not be created.');
    anonymousPlayer=data.token;
    try{localStorage.setItem(PLAYER_KEY,anonymousPlayer);}catch{}
    return anonymousPlayer;
  })().finally(()=>{playerSetup=null;});
  return playerSetup;
}
async function loadRatings(){
  if(!$('ratings-panel').open)return;
  $('ratings-status').textContent='Loading Elo…';
  try{
    const data=await scoreRequest('ratings');const rows=Array.isArray(data.players)?data.players.filter(p=>Number.isSafeInteger(p?.rating)).slice(0,50):[];
    $('rating-list').replaceChildren(...rows.map(p=>{
      const li=document.createElement('li');
      if(Number.isSafeInteger(p.rank)&&p.rank>0&&p.rank<=50)li.value=p.rank;
      li.textContent=(typeof p.label==='string'?p.label.slice(0,64):'Player')+' · '+Number(p.rating)+' Elo';
      return li;
    }));
    $('ratings-status').textContent=rows.length?'':'No completed rated games yet.';
    if(anonymousPlayer){
      try{const me=(await scoreRequest('players','GET',anonymousPlayer)).player;
        $('your-rating').textContent=Number.isSafeInteger(me?.rating)?'Your Elo: '+me.rating+' · '+me.games+' rated games':'';
      }catch{$('your-rating').textContent='';}
    }
  }catch(e){$('ratings-status').textContent=e.message;}
}
function clearRatingConsent(){ratingConsent=null;$('rated-join').hidden=true;}
async function createFriend(){
  if(room)return;
  const rated=$('rated-room').checked;
  $('create-friend').disabled=true;
  try{
    const token=rated?await getPlayer():null;
    accept(await request('','POST',{mode:'human',timeControl:selectValue('time-control'),rated,hints:!rated&&$('consent').checked},null,token));
  }catch(e){report(e.message);}
  finally{$('create-friend').disabled=false;}
}
async function join(approved=false){
  if(room)return;
  const code=cleanCode($('join-code').value);
  if(!validCode(code)){report('Enter a valid room code.');return;}
  const second=approved===true&&ratingConsent===code;
  $('join').disabled=$('confirm-rated-join').disabled=true;
  try{
    const preview=await request('/preview','POST',{room:code});
    if(code!==cleanCode($('join-code').value))return;
    if(preview.rated&&!preview.joinable){
      if(!anonymousPlayer)throw Error('This rated room already has two players.');
      return accept(await request('/reconnect','POST',{room:code},null,anonymousPlayer));
    }
    if(preview.rated&&!second){
      ratingConsent=code;$('rated-join').hidden=false;$('reconnect-rated').hidden=!anonymousPlayer;
      $('rated-join-text').textContent='Rated · '+(CLOCKS[preview.timeControl]||'Selected clock')+' · hints off. This game can change your Elo.';
      $('confirm-rated-join').focus();return;
    }
    const token=preview.rated?await getPlayer():null;
    accept(await request('/join','POST',{room:code,rated:!!preview.rated,hints:!preview.rated&&$('consent').checked},null,token));
    clearRatingConsent();
  }catch(e){report(e.message);}
  finally{$('join').disabled=$('confirm-rated-join').disabled=false;}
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
    else {cancelSearch();localWatch=cfg;engineLog=[];reviewPly=null;game=new TrapdoorGame();paused=false;render();schedule();}
  }catch(e){report(e.message);}
  finally{$('watch-live').disabled=false;}
}
function leave(){
  if(room){try{sessionStorage.removeItem('trapdoor-seat-'+room.code);}catch{}}
  cancelSearch();room=null;syncClock(null);localWatch=null;engineLog=[];paused=true;reviewPly=null;game=new TrapdoorGame();updateHash('');render();
}
function preset(id){return id==='tuned-safety'?{kingUrgency:750,rimMaterial:42,guard:'king-safety-v1',avoidCastlingWhenLegal:true}:id==='tuned'?{kingUrgency:750,rimMaterial:42}:id==='baseline'?{kingUrgency:0,rimMaterial:0}:null;}
$('export-png').onclick=async()=>{
  const button=$('export-png');button.disabled=true;$('export-png-status').textContent='Preparing PNG…';
  try{
    const {blob,filename}=await TrapdoorBoardExport.exportPng($('board'),{phase:$('phase').textContent});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    $('export-png-status').textContent='Board PNG saved.';
  }catch{ $('export-png-status').textContent='Could not save this board. Try again once the pieces load.'; }
  finally{button.disabled=false;}
};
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
$('new').onclick=()=>{if(room)return;cancelSearch();hint=null;selected=null;engineLog=[];reviewPly=null;game=new TrapdoorGame();report('');schedule();};
$('side').onchange=$('new').onclick;
$('play-white').onclick=$('play-black').onclick=e=>{$('side').value=e.currentTarget.value;$('new').onclick();};
$('back-move').onclick=()=>jumpTo((reviewPly??game.ply)-1);
$('forward-move').onclick=()=>jumpTo((reviewPly??game.ply)+1);
$('live-position').onclick=()=>jumpTo(game.ply);
$('hint').onclick=$('room-hint').onclick=getHint;
$('create-friend').onclick=createFriend;$('join').onclick=()=>join();
$('confirm-rated-join').onclick=()=>join(true);
$('reconnect-rated').onclick=async()=>{
  const code=ratingConsent, btn=$('reconnect-rated');
  if(room||!validCode(code||'')||!anonymousPlayer)return;
  btn.disabled=true;
  try{accept(await request('/reconnect','POST',{room:code},null,anonymousPlayer));clearRatingConsent();}
  catch(e){report(e.message);}
  finally{btn.disabled=false;}
};
$('join-code').oninput=clearRatingConsent;
$('rated-room').onchange=()=>{$('consent').disabled=$('rated-room').checked;};
$('ratings-panel').ontoggle=loadRatings;
$('solo-strength').onchange=()=>{if(!busy)return;cancelSearch();render();schedule();};
$('join-code').onkeydown=e=>{if(e.key==='Enter')join();};
$('watch-local').onclick=()=>watch(false);$('watch-live').onclick=()=>watch(true);
$('watch-pause').onclick=()=>{paused=!paused;if(paused)cancelSearch();report('');if(!paused)schedule();};
$('copy').onclick=async()=>{
  if(!room)return;
  const u=new URL(location.href);u.hash='room='+room.code;
  try{await navigator.clipboard.writeText(u.href);report('Invite link copied.');}
  catch{report('Copy the room code shown above to invite your friend.');}
};
$('resign-room').onclick=()=>{$('resign-confirm').hidden=false;$('resign-no').focus();};
$('resign-no').onclick=()=>{$('resign-confirm').hidden=true;$('resign-room').focus();};
$('resign-yes').onclick=async()=>{
  const seat=room;if(!seat||over()||seat.state.phase!=='active'||submitBusy)return;
  submitBusy=true;$('resign-yes').disabled=true;
  try{const x=await request('/resign','POST',{version:seat.state.version},seat);if(room===seat)installSnapshot(x.state);}
  catch(e){if(room===seat){if(e.state)installSnapshot(e.state);report(e.message);}}
  finally{submitBusy=false;$('resign-yes').disabled=false;$('resign-confirm').hidden=true;}
};
$('leave').onclick=leave;
$('flip').onclick=()=>{flipped=!flipped;render();};
setInterval(paintClock,220);setInterval(poll,1700);setInterval(()=>refreshCatalog(),60000);
const openReview=$('open-review');
if(openReview)openReview.onclick=()=>{
 const end=over();
 if(!end||game.ply===0)return;
 try{
  const result={status:String(end.status),winner:end.winner??null,reason:String(end.reason||end.status).slice(0,140)};
  sessionStorage.setItem('trapdoor-finished-review-v1',JSON.stringify({version:1,moves:moves(),result}));
  location.assign('./review.html');
 }catch{report('This browser did not allow the private review handoff.');}
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
updateCatalog();
refreshCatalog(true);
if (startupLink&&validCode(startupLink)) {
  setMode('friend');$('join-code').value=startupLink;
  let saved;try{saved=JSON.parse(sessionStorage.getItem('trapdoor-seat-'+startupLink)||'null');}catch{}
  if(saved?.code===startupLink&&saved.token)request('','GET',undefined,saved).then(x=>accept({...saved,room:saved.code,state:x.state})).catch(()=>report('Invite ready. Choose Join to enter your room.'));
  else report('Invite ready. Choose Join to take the other seat or watch.');
}
