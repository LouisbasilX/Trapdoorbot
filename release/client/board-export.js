'use strict';
globalThis.TrapdoorBoardExport=(()=>{
  const SIZE=1536, TOP=118, MARGIN=72, CELL=174;
  const styleOf=(node,pseudo)=>getComputedStyle(node,pseudo);
  function snapshot(board, options={}){
    const squares=[...board.querySelectorAll('[data-square]')];
    if(squares.length!==64||new Set(squares.map(x=>x.dataset.square)).size!==64)throw Error('The board is not ready to export.');
    return {viewPly:Number(board.dataset.viewPly)||0,swept:board.dataset.swept==='true',
      phase:String(options.phase||'').slice(0,64), squares:squares.map(node=>{
        const art=node.querySelector('img.piece');
        const url=art&&new URL(art.getAttribute('src'),location.href);
        const source=url&&url.origin===location.origin&&url.pathname.startsWith("/pieces/")&&/^[wb][pnbrqk][.]svg$/.test(url.pathname.slice(8))?url.href:null;
        return {source,background:styleOf(node).backgroundColor,removed:node.classList.contains('rim'),
          last:node.classList.contains('last'),square:node.dataset.square,
          badge:art&&board.dataset.pieces==='tiles'?styleOf(node,'::before').backgroundColor:null,
          coords:[...node.querySelectorAll('.coordinate')].map(x=>({c:x.textContent,kind:x.classList.contains('rank')?'rank':'file',color:styleOf(x).color}))};
      })};
  }
  async function exportPng(board,options){
    const state=snapshot(board,options);
    const loads=new Map();
    for(const t of state.squares)if(t.source&&!loads.has(t.source)){
      const img=new Image();img.src=t.source;
      loads.set(t.source,img.decode().then(()=>img));
    }
    for(const img of loads.values())await img;
    const canvas=document.createElement('canvas');canvas.width=SIZE;canvas.height=SIZE+72;
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw Error('Could not prepare the PNG on this device.');
    ctx.fillStyle='#15211d';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#f5f2e8';ctx.font='700 47px system-ui, sans-serif';ctx.fillText('Trapdoor Chess',MARGIN,69);
    ctx.fillStyle='#c6d2c7';ctx.font='24px system-ui, sans-serif';ctx.textAlign='right';
    ctx.fillText(state.phase||'Position after '+state.viewPly+' plies',SIZE-MARGIN,65);ctx.textAlign='left';
    for(const [i,t] of state.squares.entries()){
      const x=MARGIN+i%8*CELL,y=TOP+Math.floor(i/8)*CELL;
      ctx.fillStyle=t.background;ctx.fillRect(x,y,CELL,CELL);
      if(t.removed){ctx.save();ctx.beginPath();ctx.rect(x,y,CELL,CELL);ctx.clip();ctx.strokeStyle='rgba(255,255,255,.12)';ctx.lineWidth=3;
        for(let j=-CELL;j<CELL*2;j+=24){ctx.beginPath();ctx.moveTo(x+j,y);ctx.lineTo(x+j-CELL,y+CELL);ctx.stroke();}ctx.restore();}
      if(t.last){ctx.strokeStyle='#dab456';ctx.lineWidth=7;ctx.strokeRect(x+4,y+4,CELL-8,CELL-8);}
      if(t.badge&&t.badge!=='rgba(0, 0, 0, 0)'){ctx.fillStyle=t.badge;ctx.beginPath();ctx.arc(x+CELL/2,y+CELL/2,58,0,2*Math.PI);ctx.fill();}
      if(t.source){const img=await loads.get(t.source);const d=Math.round(CELL*.77);ctx.drawImage(img,x+(CELL-d)/2,y+(CELL-d)/2,d,d);}
      ctx.font='700 20px system-ui, sans-serif';
      for(const c of t.coords){ctx.fillStyle=c.color;ctx.textAlign=c.kind==='rank'?'left':'right';ctx.fillText(c.c,x+(c.kind==='rank'?9:CELL-9),y+(c.kind==='rank'?24:CELL-8));}
    }
    ctx.textAlign='left';ctx.fillStyle='#afbeb3';ctx.font='20px system-ui, sans-serif';
    ctx.fillText('Position '+state.viewPly+'  ·  '+(state.swept?'6×6 after the drop':'8×8 before the drop')+'  ·  Pieces: Cburnett, CC BY-SA 3.0',MARGIN,canvas.height-34);
    const blob=await new Promise((yes,no)=>canvas.toBlob(b=>b?yes(b):no(Error('PNG encoding failed.')),'image/png'));
    return {blob, filename:'trapdoor-position-'+state.viewPly+'.png'};
  }
  return {exportPng,snapshot};
})();
