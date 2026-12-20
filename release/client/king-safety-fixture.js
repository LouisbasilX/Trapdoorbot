'use strict';
const {TrapdoorGame}=requireTrap('./trapdoorRules');
const p='g2g3 e7e5 e2e4 d8g5 f1h3 f8b4 g1f3 g5h5 h3g2 d7d5 e4d5 e5e4'.split(' ');
const nodes=4096;
const g=new TrapdoorGame();
for(const m of p) if(!g.move(m))throw Error('Fixture history failed to replay.');
const grid=document.getElementById('fixture-board'), status=document.getElementById('fixture-result');
const detail=document.getElementById('fixture-detail'), button=document.getElementById('fixture-run');
const icons={wp:'♙',wn:'♘',wb:'♗',wr:'♖',wq:'♕',wk:'♔',bp:'♟',bn:'♞',bb:'♝',br:'♜',bq:'♛',bk:'♚'};
function render(move){
 const cells=[];
 for(const [r,row] of g.board().entries())for(const [f,piece] of row.entries()){
  const coord=String.fromCharCode(97+f)+(8-r);
  const tile=document.createElement('button');tile.type='button';tile.disabled=true;tile.dataset.square=coord;
  tile.className='square'+((r+f)%2?' dark':'')+(piece?.color==='w'?' white':piece?' black':'')+
     (move?.slice(0,2)===coord?' hint-from':move?.slice(2,4)===coord?' hint-to':'');
  if(piece)tile.textContent=icons[piece.color+piece.type];
  tile.setAttribute('aria-label',coord+(piece?' '+piece.color+' '+piece.type:''));
  cells.push(tile);
 }
 grid.replaceChildren(...cells);
}
render('');
button.onclick=async()=>{
 button.disabled=true;status.textContent='Running constrained 750/42 search…';
 try{
  const manifest=await (await fetch('./engine-catalog.json',{cache:'no-store'})).json();
  const profile=manifest.find(x=>x.id==='tuned-safety'&&x.available);
  if(!profile)throw Error('The separately built safety profile is not installed.');
  const w=new Worker('./engine-worker.js');
  const result=await new Promise((resolve,reject)=>{
   const time=setTimeout(()=>{w.terminate();reject(Error('The engine timed out.'));},19000);
   const finish=(fn,value)=>{clearTimeout(time);w.terminate();fn(value);};
   w.onmessage=event=>finish(resolve,event.data);
   w.onerror=()=>finish(reject,Error('The WASM worker could not load.'));
   w.postMessage({profile,moves:p,fen:g.fen(),nodes,diagnostic:'archived-take3-game17'});
  });
  if(!result.guard?.changed||result.move!=='e1e2')throw Error(result.error||'Constrained engine did not verify the escape fixture.');
  render(result.move);
  status.textContent='Guard applied: recorded Qe2 → engine-selected Ke2';
  detail.textContent='Actual current engine pick before the archived override: '+result.guard.liveUnconstrainedMove+' · '+result.guard.inspected+' immediate Black replies checked. This does not guarantee the rest of the game.';
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}
 finally{button.disabled=false;}
};
