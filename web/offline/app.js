const $ = (id) => document.getElementById(id);
const { TrapdoorGame, isRimSquare } = requireTrap('./trapdoorRules');
const { sanitizeWeights } = requireTrap('./engine');
const board = $('board'), status = $('status');
const glyph = { wp:'♙', wn:'♘', wb:'♗', wr:'♖', wq:'♕', wk:'♔', bp:'♟', bn:'♞', bb:'♝', br:'♜', bq:'♛', bk:'♚' };
const pieceName = {p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const key = 'trapdoorbot-approved-heuristic-v1';
let game, startFen, selected, playing = null, training = null, result = null;
let weights = sanitizeWeights(null);
try { weights = sanitizeWeights(JSON.parse(localStorage.getItem(key) || 'null')); } catch {}
function newWorker(what) {
  const url = URL.createObjectURL(new Blob([$('worker-source').textContent], {type:'text/javascript'}));
  const worker = new Worker(url);
  worker.addEventListener('error', () => URL.revokeObjectURL(url), {once:true});
  worker.addEventListener('message', () => URL.revokeObjectURL(url), {once:true});
  try { worker.postMessage(what); } catch (error) { URL.revokeObjectURL(url); worker.terminate(); throw error; }
  return worker;
}
function adaptiveTurn(){return $('opponent').value === 'adaptive' && game.turn() !== $('side').value;}
function cancelPlay(){ playing?.terminate(); playing=null; }
function render(message) {
  const swept=game.isSwept;
  $('phase').textContent = swept ? '6×6 · rim dropped' : '8×8 · ' + game.pliesUntilSweep + (game.pliesUntilSweep===1?' ply until the drop':' plies until the drop');
  board.dataset.ply=String(game.ply);
  board.replaceChildren();
  const blocked=playing || game.isGameOver() || adaptiveTurn() || game.canRedo;
  const targets=selected?game.moves({square:selected}).map(m=>m.to):[];
  const rows=game.board();
  const flip=$('side').value==='b' && $('opponent').value==='adaptive';
  for(let visibleRow=0;visibleRow<8;visibleRow++)for(let visibleCol=0;visibleCol<8;visibleCol++){
    const ri=flip?7-visibleRow:visibleRow, fi=flip?7-visibleCol:visibleCol;
    const square=String.fromCharCode(97+fi)+(8-ri);
    const p=rows[ri][fi], b=document.createElement('button');
    b.type='button';b.dataset.square=square;b.className='sq'+((ri+fi)%2?' dark':'');
    if(isRimSquare(square))b.classList.add(swept?'rim':'darkable');
    if(selected===square)b.classList.add('selected');
    if(targets.includes(square))b.classList.add('target');
    b.disabled=Boolean(blocked || swept&&isRimSquare(square));
    b.setAttribute('aria-label',(p?(p.color==='w'?'White':'Black')+' '+pieceName[p.type]+' on ':'')+square);
    if(p){b.classList.add(p.color==='w'?'piece-white':'piece-black');b.append(glyph[p.color+p.type]);}
    if(visibleRow===7||visibleCol===0){const c=document.createElement('span');c.className='coord';c.textContent=visibleRow===7&&visibleCol===0?square:visibleRow===7?square[0]:square[1];b.append(c);}
    b.onclick=()=>select(square);board.append(b);
  }
  $('moves').replaceChildren(...game.historyFull().map((m,i)=>{
    const v=document.createElement('span');v.textContent=m.san;if(i>=game.historyIndex)v.className='future';return v;
  }));
  $('undo').disabled=!game.canUndo;$('redo').disabled=!game.canRedo;
  $('resume').hidden=!(adaptiveTurn() && !game.isGameOver() && !game.canRedo && !playing);
  status.textContent = message || game.result?.reason || (game.canRedo?'Reviewing history':playing?'Adaptive is thinking…':(game.turn()==='w'?'White':'Black')+' to move'+(game.isCheck()?' · Check':''));
}
function select(square) {
  if (playing || game.isGameOver() || adaptiveTurn() || game.canRedo) return;
  const legal = selected && game.moves({square:selected}).find(m=>m.to===square&&!m.promotion);
  const promotion = selected && game.moves({square:selected}).find(m=>m.to===square&&m.promotion===$('promo').value);
  if ((legal || promotion) && game.move((legal || promotion).uci)) {
    selected=null;render();ask();return;
  }
  selected=game.get(square)?.color===game.turn()?square:null;render();
  board.querySelector('[data-square="'+square+'"]')?.focus();
}
function ask() {
  if(!adaptiveTurn()||game.isGameOver()||game.canRedo||playing)return;
  let worker;
  try { worker=newWorker({type:'move',fen:startFen,moves:game.historyVerbose().map(m=>m.uci),weights}); }
  catch {render('Worker unavailable. You can still play in Two players mode.');return;}
  playing=worker;render();
  const reject=()=>{if(playing!==worker)return;cancelPlay();render('Bot did not respond. Retry or choose Two players.');};
  const timer=setTimeout(reject,12000);
  worker.onmessage=(event)=>{
    clearTimeout(timer);
    if(playing!==worker)return;
    const move=event.data.move;
    if (!move || !game.move(move)) {reject();return;}
    cancelPlay();render();
  };
  worker.onerror=()=>{clearTimeout(timer);reject();};
}
function reset(fen) {
  cancelPlay();selected=null;startFen=fen;
  game=new TrapdoorGame(fen);render();ask();
}
$('new').onclick=() => reset();
$('opponent').onchange=() => reset();
$('side').onchange=() => reset();
$('resume').onclick=ask;
$('drop').onclick=()=>{
  $('opponent').value='local';
  reset('8/3pk3/8/4P3/8/8/4K3/8 b - - 0 12');
};
$('undo').onclick=()=>{cancelPlay();game.undo();selected=null;render();};
$('redo').onclick=()=>{cancelPlay();game.redo();selected=null;render();};
function trainingDone(){
  training?.terminate();training=null;
  $('train').disabled=false;
  $('stop').disabled=true;
}
$('train').onclick=()=>{
  if(training)return;
  result=null;$('save').disabled=true;
  const report=$('training-status');
  try {
    const worker=newWorker({type:'train',pairs:Number($('pairs').value),seed:Number($('seed').value),weights});
    training=worker;$('stop').disabled=false;$('train').disabled=true;report.textContent='Training…';
    worker.onmessage=(event)=>{
      if(training!==worker)return;
      const r=event.data;
      if(r.error){trainingDone();report.textContent=r.error;return;}
      if(r.stage==='training'){report.textContent='Training pair '+r.completed+'/'+r.target;return;}
      report.textContent=r.completed+'/'+r.target+' evaluation pairs · '+r.score.wins+'/'+r.score.draws+'/'+r.score.losses+' W/D/L · '+r.score.truncated+' cutoffs';
      if(r.stage==='done'){
        result=r;trainingDone();$('save').disabled=!r.promoted;
        report.textContent+=r.promoted?' · approved candidate available.':' · no promotion.';
      }
    };
    worker.onerror=()=>{if(training!==worker)return;trainingDone();report.textContent='Training worker could not start.';};
  }catch{ report.textContent='Worker unavailable in this HTML viewer. Open the downloaded file in Chrome, Edge or Firefox.'; }
};
$('stop').onclick=()=>{trainingDone();result=null;$('save').disabled=true;$('training-status').textContent='Stopped; no candidate saved.';};
$('save').onclick=()=>{
  if(!result?.promoted || training)return;
  weights=sanitizeWeights(result.candidate);result=null;$('save').disabled=true;
  try {localStorage.setItem(key,JSON.stringify(weights));$('training-status').textContent='Approved Adaptive weights are active.';}
  catch {$('training-status').textContent='Approved weights are active for this session only.';}
};
reset();
