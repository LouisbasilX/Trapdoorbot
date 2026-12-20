'use strict';
(() => {
 const R=TrapdoorReview, $=id=>document.getElementById(id), SVG='http://www.w3.org/2000/svg';
 const {isRimSquare}=requireTrap('./trapdoorRules');
 const name={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
 const rows=new Map();
 let session, worker=null, watch, chosen=0, busy=false, queued=[], current=null, total=0, buttons=[];
 let palette='sage', pieces='classic';
 try {
  const looks=JSON.parse(localStorage.getItem('trapdoor-look-v1')||'null');
  if(['sage','slate','oak'].includes(looks?.board))palette=looks.board;
  if(['classic','tiles'].includes(looks?.pieces))pieces=looks.pieces;
  session=R.validate(JSON.parse(sessionStorage.getItem(R.key)||'null'));
 }catch(e){$('review-result').textContent=e.message||'Open Review from a completed game.';return;}
 const {game,moves,result}=session;
 total=moves.length;
 $('review-app').hidden=false;
 $('review-result').textContent=result.reason||'Game finished.';
 const history=game.historyVerbose();
 function announce(text){$('review-progress').textContent=text;}
 function add(parent,tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined)el.textContent=text;
  parent.append(el);
  return el;
 }
 function drawBoard(display){
  const board=$('review-board'), cells=[];
  board.dataset.theme=palette;board.dataset.pieces=pieces;
  board.dataset.viewPly=String(display.ply);board.dataset.swept=String(display.isSwept);
  const last=display.historyVerbose().at(-1);
  const names=[];
  for(const [r,row] of display.board().entries())for(const [f,p] of row.entries()){
   const sq=String.fromCharCode(97+f)+(8-r), el=document.createElement('div');
   const rim=display.isSwept&&isRimSquare(sq);
   el.dataset.square=sq;
   el.className='square '+((r+f)%2?'dark':'light')+(rim?' rim':'')+(last&&(sq===last.from||sq===last.to)?' last':'')+(p?p.color==='w'?' white':' black':'');
   if(p){
    const img=add(el,'img','piece');img.alt='';img.draggable=false;img.src='./pieces/'+p.color+p.type+'.svg';
    names.push(R.sideColor(p.color)+' '+name[p.type]+' '+sq);
   }
   if(f===0)add(el,'span','coordinate rank',sq[1]);
   if(r===7)add(el,'span','coordinate file',sq[0]);
   cells.push(el);
  }
  board.setAttribute('aria-label',(last?'Position after '+last.san: 'Starting position')+'. '+(display.isSwept?'Rim dropped. ':'')+names.join(', '));
  board.replaceChildren(...cells);
 }
 function graph(){
  const svg=$('review-graph');svg.replaceChildren();
  function node(tag,attrs){
   const n=document.createElementNS(SVG,tag);
   for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
   svg.append(n);
   return n;
  }
  const x=i=>10+(320*i/Math.max(total,1));
  node('line',{x1:10,x2:330,y1:55,y2:55,class:'mid'});
  if(total>=24)node('line',{x1:x(24),x2:x(24),y1:7,y2:103,class:'drop'});
  let prior=null;
  for(let i=1;i<=total;i++){
   const row=rows.get(i-1), score=R.valueForComparison(row?.terminal||row?.playedLine);
   if(score===null){prior=null;continue;}
   const white=score*(row.side==='w'?1:-1), y=55-Math.max(-45,Math.min(45,white/18)), cx=x(i);
   if(prior)node('line',{x1:prior.x,x2:cx,y1:prior.y,y2:y,class:'trend'});
   node('circle',{cx,cy:y,r:i===chosen?4:row.tactic?3:2,class:row.tactic?'point brilliant':'point'});
   prior={x:cx,y};
  }
  node('line',{x1:x(chosen),x2:x(chosen),y1:8,y2:102,class:'cursor'});
  svg.setAttribute('aria-label','White-perspective advantage. '+rows.size+' of '+total+' moves attempted. The selected move is '+chosen+'.');
 }
 const bestStatus=(row)=>{
  const played=row.terminal||row.playedLine;
  if(row.tactic)return ['Trapdoor Brilliant · '+row.tactic.kind,row.tactic.reason+' Engine alternative: '+row.tactic.alternate+'.'];
  if(row.drop&&row.terminal)return ['Rim drop', 'The board itself confirms this result. The final move is not assumed brilliant.'];
  if(!row.best||!played)return ['Unclear','The engine did not produce a comparable exact line for this move. No move grade assigned.'];
  if(row.best.pv[0]===row.uci)return ['Engine choice','This was the engine’s preferred legal move at the fixed review budget.'];
  const loss=R.valueForComparison(row.best)-R.valueForComparison(played);
  if(loss<=45)return ['Close alternative','The engine does not show a clear advantage for another move at this search budget.'];
  return loss<140?['Missed chance','The pinned engine favors another line at this budget.']:['Costly move','The checked alternative evaluates substantially better. Treat short searches as estimates.'];
 };
 function paint(){
  game.goToPly(chosen);
  drawBoard(game);
  graph();
  $('review-first').disabled=$('review-prev').disabled=chosen===0;
  $('review-last').disabled=$('review-next').disabled=chosen===total;
  $('review-position').textContent=chosen===0?'Starting position':Math.ceil(chosen/2)+(chosen%2?'. ':'… ')+history[chosen-1].san+(game.isSwept?' · after drop':'');
  for(const [i,b] of buttons.entries()){
   if(!b)continue;
   b.classList.toggle('current',i+1===chosen);
   b.toggleAttribute('aria-current',i+1===chosen);
   b.classList.toggle('brill',!!rows.get(i)?.tactic);
  }
  const row=rows.get(chosen-1);
  $('review-summary').classList.toggle('brilliant',!!row?.tactic);
  $('review-caption').textContent=chosen?R.sideColor(history[chosen-1].color)+' played '+history[chosen-1].san:'';
  const [grade,answer]=row?bestStatus(row):[chosen?'Not analyzed yet':'Starting position',chosen?'Analyze the completed game to compare this move with the engine.':'Choose a move or begin the game analysis.'];
  $('review-grade').textContent=grade;
  $('review-explanation').textContent=answer;
  $('review-line').textContent=row?.playedLine?'Played · '+R.fmt(row.terminal||row.playedLine)+' · '+row.playedLine.san.join(' '):'';
  $('review-best').textContent=row?.best?'Engine · '+R.fmt(row.best)+' · '+row.best.san.join(' '):'';
 }
 function jump(i){chosen=Math.min(total,Math.max(0,i));paint();}
 const list=$('review-moves');
 for(let i=0;i<total;i+=2){
  const row=add(list,'div','move-row');add(row,'span','move-number',Math.floor(i/2)+1+'.');
  for(let j=i;j<i+2;j++){
   const b=add(row,'button','',history[j]?.san||'');b.type='button';b.disabled=!history[j];
   if(history[j]){b.onclick=()=>jump(j+1);buttons[j]=b;b.setAttribute('aria-label',Math.ceil((j+1)/2)+'. '+R.sideColor(history[j].color)+' '+history[j].san);}
  }
 }
 $('review-first').onclick=()=>jump(0);$('review-prev').onclick=()=>jump(chosen-1);$('review-next').onclick=()=>jump(chosen+1);$('review-last').onclick=()=>jump(total);
 document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName||''))return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(chosen+(e.key==='ArrowLeft'?-1:1));}
 });
 function update(){
  $('review-analyze').disabled=busy||rows.size===total;
  $('review-analyze').textContent=rows.size===total?'Analysis complete':rows.size?'Continue analysis':'Analyze game';
  $('review-stop').hidden=!busy;
 }
 function stop(text){
  worker?.terminate();worker=null;clearTimeout(watch);current=null;busy=false;
  announce(text);update();
 }
 function process(){
  if(!queued.length){stop('Checked '+rows.size+' of '+total+' moves.');return;}
  current=queued.shift();
  worker.postMessage({type:'move',index:current});
  clearTimeout(watch);
  watch=setTimeout(()=>stop('Review engine timed out at move '+Math.ceil((current+1)/2)+'. Continue to retry.'),16000);
 }
 $('review-analyze').onclick=()=>{
  if(busy)return;
  if(!crossOriginIsolated){stop('This host cannot run the securely isolated review engine. The move book is still available.');return;}
  try{worker=new Worker('./review-worker.js');}catch{stop('The review engine could not start.');return;}
  // Analyze the highlighted move and the drop sequence first, then the rest in order.
  queued=[...new Set([chosen-1,23,22,21,20,...moves.keys()])].filter(i=>i>=0&&i<total&&!rows.has(i));
  busy=true;update();announce('Checking engine and completed game…');
  worker.onmessage=({data})=>{
   if(data.type==='error'){stop(data.error);return;}
   if(data.type==='ready'){
    $('review-engine').textContent='Fairy-Stockfish Trapdoor '+data.engine.commit.slice(0,7)+' · SHA-256 '+data.engine.sha256+' · '+data.engine.nodes.toLocaleString()+' nodes per search.';
    process();return;
   }
   if(data.type==='move'&&data.row.index===current){
    rows.set(current,data.row);
    announce('Checked '+rows.size+' of '+total+' moves.');
    // Analysis can land without rebuilding every board cell on long games.
    if(chosen===current+1)paint();else {graph();buttons[current]?.classList.toggle('brill',!!data.row.tactic);}
    process();
   }
  };
  worker.onerror=()=>stop('The review worker stopped unexpectedly. You can continue from the completed analyses.');
  worker.postMessage({type:'init',game:{version:1,moves,result}});
  watch=setTimeout(()=>stop('Could not start the review engine.'),16000);
 };
 $('review-stop').onclick=()=>stop('Paused after '+rows.size+' of '+total+' moves.');
 addEventListener('pagehide',()=>worker?.terminate());
 jump(total);update();announce('Choose a move to review. Engine analysis starts only when you ask.');
})();
