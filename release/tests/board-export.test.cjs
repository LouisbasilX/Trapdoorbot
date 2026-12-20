const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../browser-assets/board-export.js'),'utf8');
function testBoard({reverse=false,external=false,swept=false}={}){
  const rects=[], texts=[], pictures=[], urls=[], styles={backgroundColor:'#927264',color:'#fff'};
  const ctx={fillRect:(...a)=>rects.push(a),fillText:(...a)=>texts.push(a),drawImage:(img,...a)=>pictures.push([img.src,...a]),beginPath(){},arc(){},fill(){},save(){},restore(){},moveTo(){},lineTo(){},rect(){},strokeRect(){},stroke(){},clip(){}};
  const canvas={getContext:()=>ctx,toBlob:cb=>cb(new Blob(['fake'],{type:'image/png'}))};
  const app=vm.createContext({URL,location:{href:'https://stable.example/index.html#room=ABC',origin:'https://stable.example'},getComputedStyle:()=>styles,document:{createElement:n=>{assert.equal(n,'canvas');return canvas;}},Image:class{decode(){urls.push(this.src);return Promise.resolve();}}});
  vm.runInContext(src,app);
  const tiles=Array.from({length:64},(_,i)=>({
    dataset:{square:'abcdefgh'[i%8]+(8-Math.floor(i/8))},
    classList:{contains:n=>n==='rim'&&swept&&i<8},
    querySelector:()=>[4,60].includes(i)?{getAttribute:()=>external?'https://outside.example/pieces/wk.svg':'./pieces/wk.svg'}:null,
    querySelectorAll:()=>[{classList:{contains:()=>true},textContent:String(8-Math.floor(i/8))}],
  }));
  const board={dataset:{viewPly:'24',swept:String(swept)},querySelectorAll:()=>reverse?tiles.toReversed():tiles};
  return {rects,texts,pictures,urls,canvas,board,api:app.TrapdoorBoardExport};
}
test('export preserves display order, phase, and image artwork but never embeds a private URL',async()=>{
  const c=testBoard({reverse:true,swept:true});
  assert.equal(c.api.snapshot(c.board).squares[0].square,'h1');
  const value=await c.api.exportPng(c.board,{phase:'Rim removed'});
  assert.equal(c.canvas.width,1536);assert.equal(c.canvas.height,1608);
  assert.equal(value.filename,'trapdoor-position-24.png');assert.equal(value.blob.type,'image/png');
  assert.equal(c.pictures.length,2);assert.equal(c.urls.length,1);
  assert.equal(c.rects.length,65);assert.ok(c.texts.some(t=>t[0]==='Rim removed'));
  assert(!JSON.stringify([c.texts,c.urls]).includes('#room'));
});
test('export refuses cross-origin piece rendering and partial boards',async()=>{
  const c=testBoard({external:true});
  await c.api.exportPng(c.board);
  assert.equal(c.pictures.length,0);
  assert.throws(()=>c.api.snapshot({...c.board,querySelectorAll:()=>[]}),/not ready/);
});
