#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path");
const [ref, file, label="Take", prep=""]=process.argv.slice(2);
if(!ref||!file)throw new Error("Usage: node make-evidence.cjs referee.js games.jsonl [label] [provenance]");
const {TrapdoorGame}=require(path.resolve(ref)), dir=path.dirname(file);
const meta=JSON.parse(fs.readFileSync(file+".meta.json","utf8"));
const stats=JSON.parse(fs.readFileSync(file+".summary.json","utf8"));
const games=fs.readFileSync(file,"utf8").trim().split("\n").map(JSON.parse).sort((a,b)=>a.game-b.game);
if(games.length!==meta.pairCount*2||new Set(games.map(x=>x.game)).size!==games.length)throw new Error("Wrong actual game count");
const labelOf=c=>c==="w"?"White":"Black";
const points=x=>x.result==="W"?1:x.result==="D"?.5:0;
const pct=x=>(100*x).toFixed(1)+"%";
const escapeCsv=s=>'"'+String(s??"").replaceAll('"','""')+'"';
const write=(name,s)=>fs.writeFileSync(path.join(dir,name),s);
const header=["Game","Opening pair","Candidate color","Candidate result","Termination","Plies","Board dropped","Opening UCI","Complete UCI"];
write("games.csv",header.join(",")+"\n"+games.map(g=>[g.game,g.opening,labelOf(g.candidateColor),g.result,g.reason,g.moves.length,g.swept,g.prefix.join(" "),g.moves.join(" ")].map(escapeCsv).join(",")).join("\n")+"\n");
const paired=[];
for(let i=1;i<=meta.pairCount;i++){
 const pair=games.filter(g=>g.opening===i);
 if(pair.length!==2||pair[0].candidateColor===pair[1].candidateColor||JSON.stringify(pair[0].prefix)!==JSON.stringify(pair[1].prefix))
   throw new Error("Pair isolation violation "+i);
 const valid=pair.every(g=>g.result!=="INVALID");
 paired.push({opening:i,w:pair.find(g=>g.candidateColor==="w").result,b:pair.find(g=>g.candidateColor==="b").result,score:valid?pair.reduce((j,g)=>j+points(g),0):null,prefix:pair[0].prefix});
}
const valid=paired.filter(x=>x.score!==null);
const pairpoints=valid.map(x=>x.score/2);
const avg=pairpoints.length?pairpoints.reduce((a,b)=>a+b,0)/pairpoints.length:null;
function interval(a) {
 if(!a.length)return null;
 let x=94657013; const rnd=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;};
 const values=[];
 for(let i=0;i<12000;i++){let y=0;for(let j=0;j<a.length;j++)y+=a[Math.floor(rnd()*a.length)];values.push(y/a.length);}
 values.sort((a,b)=>a-b);return[values[299],values[11699]];
}
const ci=interval(pairpoints), candidate=stats.total;
const table=rows=>rows.map(a=>"| "+a.join(" | ")+" |").join("\n");
const pairTable=table([["Opening","Branch White","Branch Black","Branch points / 2","Start (UCI)"],["---","---","---","---","---"],...paired.map(p=>[p.opening,p.w,p.b,p.score??"Invalid","`"+p.prefix.join(" ")+"`"])]);
const summary=[
 "# Trapdoorbot head-to-head · "+label,
 "",
 prep,
 "",
 "## Outcome",
 "",
 `Branch: **${candidate.W} wins, ${candidate.D} draws, ${candidate.L} losses**, ${candidate.INVALID} invalid. Branch finished with **${avg===null?"no valid pairs":pct(avg)}** of valid paired points; baseline **${avg===null?"no valid pairs":pct(1-avg)}**. Draws count as ½ point. ${ci?`Descriptive 95% bootstrap range across whole opening pairs: ${pct(ci[0])}–${pct(ci[1])}.`:""} This fixed-node short test is not an Elo estimate.`,
 "",
 table([["Candidate color","Wins","Draws","Losses","Invalid"],["---","---:","---:","---:","---:"],...[[stats.asWhite,"White"],[stats.asBlack,"Black"]].map(([d,n])=>[n,d.W,d.D,d.L,d.INVALID])]),
 "",
 "Terminal counts: "+Object.entries(stats.reasons).map(([k,v])=>`${k}: ${v}`).join("; ")+".",
 "",
 "## Protocol",
 "",
 `${meta.pairCount} distinct legal six-ply openings, seed ${meta.openingSeed}, paired with colors swapped, identical ${meta.nodes} nodes per move, ${meta.threads} thread and ${meta.hash} MB hash per engine, classical evaluation (NNUE explicitly off), at most ${meta.maxPly} plies. Both received the same full UCI move history, no opening-book continuation, separate process per game and common branch rules referee. Unknown moves/timeouts remain invalid and are excluded, never wins. A cap counts as a draw and is labeled. Search cannot be judged by simulated LLM moves; logged UCI replies were replayed in the same rules referee.`,
 "",
 "- Baseline native SHA-256: `"+meta.baselineSha256+"`",
 "- Candidate native SHA-256: `"+meta.candidateSha256+"`",
 "- Referee JS SHA-256: `"+meta.refereeSha256+"`",
 "- Candidate Trapdoor King Urgency override: "+(meta.candidateKingUrgency??"none"),
 "- Candidate Trapdoor Rim Material override: "+(meta.candidateRimMaterial??"none"),
 "",
 "## Paired outcomes",
 "",
 pairTable,
 "",
 "### Replay",
 "",
 "Open `replay.html` locally to step or play all actual games. Each frame is reconstructed from the logged UCI moves. `games.pgn` is annotated with `[Variant \"Trapdoor\"]`; ordinary PGN programs will not understand the mid-game board change. `games.jsonl` is authoritative and includes the engine side, nodes and depth for every move, and `games.csv` is a spreadsheet-friendly index. No generated win video is kept for a losing or inconclusive take. These records include losses and draws.",
 ""
];
write("RESULTS.md",summary.join("\n"));
function pgnResult(g){if(g.result==="INVALID")return"*";if(!g.winner)return"1/2-1/2";return g.winner==="w"?"1-0":"0-1";}
write("games.pgn",games.map(g=>{
  const r=pgnResult(g),tags={
    Event:"Trapdoorbot engine comparison "+label,Site:"Local benchmark",Date:"2026.12.20",Round:String(g.game),White:g.candidateColor==="w"?"Branch":"Main",Black:g.candidateColor==="b"?"Branch":"Main",Result:r,Variant:"Trapdoor",OpeningPair:String(g.opening),Termination:g.reason};
  const san=g.san.map((m,i)=>(i%2===0?`${Math.floor(i/2)+1}. `:"")+m).join(" ");
  return Object.entries(tags).map(([k,v])=>`[${k} "${String(v).replace(/[\n"\\]/g," ")}"]`).join("\n")+"\n\n"+san+" "+r+"\n";
}).join("\n"));
const replay=games.map(g=>{
  const b=new TrapdoorGame(), frames=[[b.fen().split(" ")[0],false]];
  g.moves.forEach((u,i)=>{
    const m=b.move(u);if(!m || m.san!==g.san[i])throw new Error("Replay mismatch in game "+g.game+" ply "+(i+1));
    frames.push([b.fen().split(" ")[0],b.isSwept]);
  });
  if(b.fen()!==g.finalFen)throw new Error("Final FEN mismatch in game "+g.game);
  return {game:g.game,pair:g.opening,c:g.candidateColor,r:g.result,reason:g.reason,uci:g.moves,san:g.san,frames};
});
const html=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trapdoorbot match replays</title>
<style>
:root{color-scheme:dark;font:16px system-ui,sans-serif;background:#101623;color:#edf1fa}body{margin:auto;max-width:1040px;padding:18px}h1{font-size:clamp(1.3rem,4vw,2.3rem);margin:.4em 0}
main{display:grid;grid-template-columns: minmax(270px,1.4fr) minmax(230px,1fr);gap:24px}.board{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;border:1px solid #41506b;border-radius:10px;overflow:hidden}
.cell{position:relative;display:grid;place-items:center;font-family:"DejaVu Sans","Segoe UI Symbol",sans-serif;font-size:clamp(1.9rem,5.4vw,4rem);line-height:1}.light{background:#b4c3d0}.dark{background:#587286}.down{background:#182031;color:#485875}.last{background:#a69450}.coord{font:10px system-ui,sans-serif;position:absolute;bottom:3px;left:3px;color:#d7e8f9;pointer-events:none}.w{color:#fff;text-shadow:0 1px 2px #000}.b{color:#101624;text-shadow:0 1px 1px #b1c6d8}
.controls{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px}.controls input{width:100%}button,select{background:#26364f;color:#fff;padding:9px;border:1px solid #617794;border-radius:6px;max-width:100%}button:focus-visible,select:focus-visible{outline:2px solid #e7bd6f}aside{padding:12px 15px;background:#182439;border-radius:10px}
#moves{display:flex;flex-wrap:wrap;gap:5px;max-height:430px;overflow:auto;padding:8px 1px}#moves button{padding:4px 6px;border-color:transparent}#moves .current{background:#766026}p{line-height:1.45}.meta{color:#b5c4e0}label{display:block;margin-bottom:5px}
@media(max-width:650px){main{grid-template-columns:1fr;gap:10px}.cell{font-size:clamp(1.7rem,9.3vw,3.3rem)}#moves{max-height:190px}}
</style>
<h1 id="title"></h1><p id="score" class="meta"></p>
<main><section aria-label="Recorded chess board"><div class="board" id="board"></div><div class="controls">
<label for="slider" id="ply"></label><input id="slider" type="range" min="0" value="0" aria-label="Replay ply">
<button id="first">Start</button><button id="prev">← Back</button><button id="play">▶ Play</button><button id="next">Next →</button><button id="last">End</button><button id="flip">Flip board</button>
</div></section><aside>
<label for="game">Recorded game</label><select id="game"></select><p id="detail"></p><p id="phase" class="meta"></p><div id="moves" aria-label="Recorded moves"></div></aside>
</main>
<script type="application/json" id="data">${JSON.stringify({label,stats,meta:{nodes:meta.nodes,openingSeed:meta.openingSeed},replay}).replaceAll("<","\\u003c")}</script>
<script>
"use strict";
const d=JSON.parse(document.getElementById("data").textContent), $=id=>document.getElementById(id), files="abcdefgh",glyph={K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"};
let i=0,n=0,flip=false,timer=0;
const select=$("game");
for(const g of d.replay){const o=document.createElement("option");o.value=select.length;o.textContent="Game "+g.game+" · "+(g.c==="w"?"White":"Black")+" · "+({W:"Branch wins",L:"Main wins",D:"Draw",INVALID:"Invalid"}[g.r]);select.append(o);}
$("title").textContent="Trapdoorbot: "+d.label;
$("score").textContent="Branch "+d.stats.total.W+" wins · "+d.stats.total.D+" draws · "+d.stats.total.L+" losses · "+d.stats.total.INVALID+" invalid | "+d.meta.nodes+" nodes/move | seed "+d.meta.openingSeed;
function setPly(p){n=Math.max(0,Math.min(d.replay[i].frames.length-1,p));draw();}
function halt(){if(timer)clearInterval(timer);timer=0;$("play").textContent="▶ Play";}
function draw(){
 const g=d.replay[i],f=g.frames[n],fen=f[0],rim=f[1],board=$("board"),cells=[];
 const raw=[...fen.replaceAll("/","").replace(/\\d/g,s=>".".repeat(+s))];
 const uci=g.uci[n-1]??"",squares=[uci.slice(0,2),uci.slice(2,4)];
 for(let k=0;k<64;k++){const j=flip?63-k:k,r=j>>3,c=j%8,s=files[c]+(8-r),p=raw[j];const x=document.createElement("div");
  x.className="cell "+(rim&&(r===0||r===7||c===0||c===7)?"down":squares.includes(s)?"last":(r+c)%2?"dark":"light");
  x.title=s+(p==="."?"":": "+p);
  if(p!=="."){const z=document.createElement("span");z.textContent=glyph[p]??"?";z.className=p===p.toUpperCase()?"w":"b";x.append(z);}
  const label=document.createElement("span");label.className="coord";label.textContent=s;x.append(label);cells.push(x);
 }
 board.replaceChildren(...cells);
 $("slider").max=g.frames.length-1;$("slider").value=n;
 $("ply").textContent="Ply "+n+" / "+(g.frames.length-1);
 $("detail").textContent="Opening pair "+g.pair+" · Candidate "+(g.c==="w"?"White":"Black")+" · "+g.reason;
 $("phase").textContent=rim?"Rim dropped · b2–g7 playable":n>=24?"Finished before rim drop":"8×8 phase · "+(24-n)+" plies to drop";
 [...$("moves").children].forEach((el,j)=>el.className=j+1===n?"current":"");
}
function movebuttons(){
 const g=d.replay[i];$("moves").replaceChildren(...g.san.map((m,j)=>{const b=document.createElement("button");b.textContent=(j%2===0?(j/2+1)+". ":"")+m;b.onclick=()=>{halt();setPly(j+1);};return b;}));
}
select.onchange=()=>{halt();i=+select.value;n=0;movebuttons();draw();};
$("slider").oninput=()=>{halt();setPly(+$("slider").value);};
$("first").onclick=()=>{halt();setPly(0);};$("last").onclick=()=>{halt();setPly(100000);};
$("prev").onclick=()=>{halt();setPly(n-1);};$("next").onclick=()=>{halt();setPly(n+1);};
$("play").onclick=()=>{if(timer){halt();return;}if(n>=d.replay[i].uci.length)setPly(0);$("play").textContent="⏸ Pause";timer=setInterval(()=>{setPly(n+1);if(n>=d.replay[i].uci.length)halt();},490);};
$("flip").onclick=()=>{flip=!flip;draw();};
movebuttons();draw();
</script></html>`;
write("replay.html",html);
console.log("Verified "+games.length+" legal move logs and final FENs; wrote replay frames, "+paired.length+" color-swapped pairs, CSV, PGN, and scorecard.");
