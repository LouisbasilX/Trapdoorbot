import {GOALS, MAX_HISTORY, createGame, encodeCode, decodeCode, parseImport, validatePuzzle} from './puzzle-model.mjs';
import {BANK} from './puzzle-bank.mjs';
const {TrapdoorGame,isRimSquare}=requireTrap('./trapdoorRules');
const $=id=>document.getElementById(id);
const board=$('puzzle-board');
const pieceNames={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const color=c=>c==='w'?'White':'Black';
const localKey='trapdoor-puzzle-progress-v1';
let solved=new Set(), active, game, proof, flip, selected, pending, highlight, busy=false, finished=false, opening=false, generation=0;
try {
  const old=JSON.parse(localStorage.getItem(localKey)||'[]');
  if(Array.isArray(old))solved=new Set(old.filter(id=>BANK.some(p=>p.id===id)));
}catch{}
const lookup=new Map(BANK.map(row=>[row.id,row]));
const checked=new Map();
const customId='custom';
const setStatus=(m, state='')=>{$('status').textContent=m;$('status').className='feedback'+(state?' '+state:'');};
const notify=(id,text)=>{$(id).textContent=text;};
const persist=()=>{try{localStorage.setItem(localKey,JSON.stringify([...solved]));}catch{}};
const addOption=(node,value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;node.append(o);};
function chooser() {
  const box=$('choose');
  box.replaceChildren();
  for(const [index,p] of BANK.entries())addOption(box,p.id,String(index+1).padStart(2,'0')+'  '+p.title+(solved.has(p.id)?'  ✓':''));
  if(active.id===customId)addOption(box,customId,'Custom puzzle');
  box.value=active.id;
  $('score').textContent=solved.size+' / '+BANK.length+' solved';
}
function statusContext() {
  $('side').textContent=game.result ? (game.result.winner ? color(game.result.winner)+' wins' : 'Draw') : color(game.turn())+' to move';
  $('phase').textContent=game.isSwept?'Rim dropped · 6×6':game.pliesUntilSweep===1?'Rim drops after this move':game.pliesUntilSweep+' plies to collapse';
  $('hint').disabled=opening||busy||finished;
  $('show').disabled=opening||busy;
  $('next').disabled=busy||opening;
  $('promotion').hidden=!pending;
}
function renderBoard(focus='') {
  const rows=game.board(), activeMove=!opening&&!busy&&!finished&&!game.result;
  const target=new Set(selected?game.moves({square:selected}).map(m=>m.to):[]);
  const last=game.historyVerbose().at(-1);
  const cells=[];
  for(let i=0;i<64;i++){
    const j=flip?63-i:i,r=j>>3,f=j&7,sq=String.fromCharCode(97+f)+(8-r),p=rows[r][f];
    const rim=game.isSwept&&isRimSquare(sq), node=document.createElement('button');
    node.type='button';node.dataset.square=sq;
    node.className='tile '+((r+f)%2?'dark':'light')+(rim?' rim':'')+(p?' occupied':'')+
      (target.has(sq)?' target':'')+(last?.from===sq||last?.to===sq?' last':'')+(highlight===sq?' hint-tile':'');
    node.disabled=rim||!activeMove;
    node.setAttribute('aria-pressed',String(sq===selected));
    node.setAttribute('aria-label',p?color(p.color)+' '+pieceNames[p.type]+' on '+sq:sq+(rim?', removed':''));
    if(p){
      const image=document.createElement('img');
      image.src='./pieces/'+p.color+p.type+'.svg';image.draggable=false;image.alt='';image.className='piece';
      node.append(image);
    }
    for(const [cond,kind,txt] of [[(i&7)===0,'rank',sq[1]], [i>=56,'file',sq[0]]]){
      if(cond){const span=document.createElement('span');span.className='coord '+kind;span.textContent=txt;span.setAttribute('aria-hidden','true');node.append(span);}
    }
    node.addEventListener('click',()=>click(sq));cells.push(node);
  }
  board.replaceChildren(...cells);
  if(focus) board.querySelector('[data-square="'+focus+'"]')?.focus({preventScroll:true});
  statusContext();
}
function fresh() {
  generation++;game=createGame(TrapdoorGame,active.history);selected=pending=highlight=null;busy=finished=false;
  $('line').textContent=''; $('show').textContent='Show solution';
  setStatus('Select a piece, then its destination.');
  renderBoard();
}
function verify(p) {
  if(typeof Worker!=='function')return Promise.resolve().then(()=>validatePuzzle(TrapdoorGame,p));
  return new Promise((resolve,reject)=>{
    let worker;
    try{worker=new Worker('./puzzle-verify-worker.js');}catch(error){reject(error);return;}
    const timeout=setTimeout(()=>finish(Error('Puzzle verification timed out. Try a shorter challenge.')),20000);
    function finish(error,proof){
      clearTimeout(timeout);worker.terminate();
      if(error)reject(error);
      else resolve(proof);
    }
    worker.onerror=()=>finish(Error('Puzzle verifier could not load. Reload this page and try again.'));
    worker.onmessage=ev=>{
      const m=ev.data;
      if(!m?.ok)finish(Error(m?.error||'Puzzle could not be verified.'));
      else finish(null,m.proof);
    };
    worker.postMessage({goal:p.goal,history:p.history});
  });
}
function setOpening(value) {
  opening=value;
  for (const button of document.querySelectorAll('#reset,#flip,#hint,#show,#next,#choose,#import-form button,#create-form button'))
    button.disabled=value;
  board.setAttribute('aria-busy',String(value));
  if(game)renderBoard();
}
async function open(p) {
  if(opening)return false;
  let candidateProof=checked.get(p.id);
  if(!candidateProof){
    setOpening(true);setStatus('Verifying the position and legal replies…');
    try{candidateProof=await verify(p);}
    catch(e){setStatus(e.message,'error');throw e;}
    finally{setOpening(false);}
  }
  if(p.id!==customId)checked.set(p.id,candidateProof);
  active=p;proof=candidateProof;flip=proof.attacker==='b';
  $('goal').textContent=GOALS[p.goal].label;
  $('title').textContent=p.title;
  $('prompt').textContent=GOALS[p.goal].prompt+(p.goal==='force'?' Find the first move.':'');
  $('share').value=encodeCode(p);
  const source=$('source');source.replaceChildren();
  if(p.take){
    const link=document.createElement('a');link.href='./replays/take-0'+p.take+'.html';link.textContent='Archive take '+p.take+' · game '+p.match;
    source.append(link,' · Ply '+p.history.length);
  }else source.textContent='Custom game history · Ply '+p.history.length;
  chooser();fresh();return true;
}
async function importPuzzle(candidate) {
  const code=encodeCode(candidate);
  const builtIn=BANK.find(p=>encodeCode(p)===code);
  return open(builtIn??{...candidate,id:customId,title:'Custom position',note:'The goal was verified against every legal reply used in the proof.'});
}
function click(sq){
  if(game.result||finished||busy||opening)return;
  const p=game.get(sq);
  if(selected){
    const options=game.moves({square:selected}).filter(m=>m.to===sq);
    if(options.length===1){chooseMove(options[0].uci);return;}
    if(options.length>1 && options.every(m=>m.promotion)){
      pending=options;statusContext();$('promotion').querySelector('button').focus();return;
    }
  }
  selected=p?.color===game.turn()?(selected===sq?null:sq):null;
  highlight=null;renderBoard(sq);
}
function chooseMove(uci){
  const sequence=proof.lines[uci];
  pending=selected=highlight=null;
  if(!sequence){
    const fail=proof.failures[uci];
    const test=createGame(TrapdoorGame,active.history);
    const own=test.move(uci);
    if(!own){setStatus('Try a legal move.','error');renderBoard();return;}
    const reply=fail?.[1]?test.move(fail[1]):null;
    setStatus(reply?own.san+' does not force the goal. '+color(reply.color)+' can reply '+reply.san+'.':
      own.san+' is legal, but it misses the goal. Try another move.','error');
    renderBoard(own.from);return;
  }
  play(sequence,true);
}
function play(sequence,earned){
  fresh(); const current=generation;movesStep(0,[]);
  function movesStep(i,san){
    if(current!==generation)return;
    busy=true;
    if(i<sequence.length){
      const move=game.move(sequence[i]);
      if(!move){setStatus('The proof could not be replayed. Reset to try again.','error');busy=false;finished=true;renderBoard();return;}
      san.push(move.san);$('line').textContent=san.join('  ›  ');
    }
    if(i+1<sequence.length){
      setStatus('Correct first move. Replaying a verified answer…','good');renderBoard();
      setTimeout(()=>movesStep(i+1,san),430);return;
    }
    finished=true;busy=false;
    if(earned && active.id!==customId){solved.add(active.id);persist();chooser();}
    const fallback=active.goal==='escape'?'Your king survived the collapse.':active.goal==='mate'?'The move is checkmate.':'The opposing king drops.';
    setStatus((earned?'Solved. ':'Solution. ')+(active.note||fallback),'good');
    $('show').textContent='Replay solution';renderBoard();
  }
}
$('promotion').addEventListener('click',ev=>{
  const pick=ev.target.closest('[data-promote]');
  if(!pick||!pending)return;
  const match=pending.find(m=>m.promotion===pick.dataset.promote);
  pending=null;if(match)chooseMove(match.uci);else renderBoard(selected);
});
$('reset').addEventListener('click',fresh);
$('flip').addEventListener('click',()=>{flip=!flip;renderBoard();});
$('hint').addEventListener('click',()=>{
  if(busy||finished)return;
  const m=Object.keys(proof.lines)[0];highlight=m.slice(0,2);selected=null;
  setStatus('Hint: one solution starts on '+highlight+'.');renderBoard(highlight);
});
$('show').addEventListener('click',()=>{if(!busy)play(Object.values(proof.lines)[0],false);});
$('next').addEventListener('click',async()=>{
  const i=BANK.findIndex(p=>p.id===active.id);
  const rest=BANK.slice(i+1).concat(BANK.slice(0,i+1));
  try{await open(rest.find(p=>!solved.has(p.id))??rest[0]);}catch(e){setStatus(e.message,'error');}
});
$('choose').addEventListener('change',async e=>{const p=lookup.get(e.target.value);try{if(p)await open(p);}catch(error){chooser();setStatus(error.message,'error');}});
$('share').addEventListener('focus',e=>e.currentTarget.select());
async function copy(link){
  const ul=new URL(location.href);ul.hash='p='+$('share').value;
  const value=link?ul.href:$('share').value;
  try{await navigator.clipboard.writeText(value);notify('share-status',link?'Link copied.':'Puzzle code copied.');}
  catch{$('share').select();notify('share-status','Clipboard access unavailable. Copy the selected puzzle code manually.');}
}
$('copy').addEventListener('click',()=>copy(false));$('copylink').addEventListener('click',()=>copy(true));
$('import-form').addEventListener('submit',async ev=>{
  ev.preventDefault();
  try{if(await importPuzzle(parseImport($('import-value').value)))notify('share-status','Puzzle verified and loaded.');}
  catch(e){notify('share-status',e.message);}
});
for(const [name,details] of Object.entries(GOALS))addOption($('goal-value'),name,details.label);
$('create-form').addEventListener('submit',async ev=>{
  ev.preventDefault();
  try{
    const raw=$('history-value').value;
    if(raw.length>460)throw Error('Puzzle history is too long.');
    const history=raw.trim().toLowerCase().split(/\s+/);
    if(history.length>MAX_HISTORY)throw Error('Use at most '+MAX_HISTORY+' plies.');
    if(await importPuzzle({history,goal:$('goal-value').value}))notify('create-status','Verified. The new TD1 code is in the share panel.');
  }catch(e){notify('create-status',e.message);}
});
try{await open(BANK.find(p=>!solved.has(p.id))??BANK[0]);}catch(e){setStatus(e.message,'error');}
if(location.hash){
  const match=/^#p=(TD1\.[A-Za-z0-9_-]{1,186})$/.exec(location.hash);
  try{if(!match)throw Error('Invalid puzzle link.');await importPuzzle(decodeCode(match[1]));}
  catch(e){setStatus(e.message+' Showing the training bank instead.','error');}
}
