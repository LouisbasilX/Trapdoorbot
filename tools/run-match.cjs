#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const {spawn} = require("node:child_process");
const {createHash} = require("node:crypto");
const [referee, baseline, candidate, outfile, openingSeed = "20261220", nodes = "4096", concurrency = "4", pairCount = "30"] = process.argv.slice(2);
if (!referee || !baseline || !candidate || !outfile || !/^\d+$/.test(openingSeed) || ![nodes, concurrency, pairCount].every(v => /^\d+$/.test(v) && +v > 0)) {
  throw new Error("Usage: node run-match.cjs rules.js BASELINE CANDIDATE RESULTS.jsonl [seed] [nodes] [workers] [pairs]");
}
const {TrapdoorGame} = require(path.resolve(referee));
const config = {openingSeed: +openingSeed, nodes: +nodes, concurrency: +concurrency, pairCount: +pairCount, maxPly: 240, threads: 1, hash: 16, classical: true, candidateKingUrgency: process.env.TRAP_KING_URGENCY === undefined ? null : +process.env.TRAP_KING_URGENCY, candidateRimMaterial: process.env.TRAP_RIM_MATERIAL === undefined ? null : +process.env.TRAP_RIM_MATERIAL};
const sha = name => createHash("sha256").update(fs.readFileSync(name)).digest("hex");
const evidence = {baselineSha256:sha(baseline),candidateSha256:sha(candidate),refereeSha256:sha(referee)};
function prng(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
function openings(seed,count) {
  const rand=prng(seed || 1), seen=new Set(), result=[];
  // Safe broad opening suite: first two plies in common central/fianchetto starts;
  // 4 further uniformly sampled legal plies, seeded, no duplicate resulting placement.
  const white=new Set(["e2e4","d2d4","c2c4","g1f3","g2g3","b2b3","b1c3"]);
  const black=new Set(["e7e5","e7e6","e7e5","d7d5","d7d6","c7c5","c7c6","g8f6","g7g6","b7b6","b8c6"]);
  while (result.length < count) {
    const g=new TrapdoorGame(), prefix=[];
    for (let i=0;i<6;i++) {
      const moves=g.moves().map(m=>m.uci).filter(m=>i===0?white.has(m):i===1?black.has(m):true).sort();
      const m=moves[Math.floor(moves.length*rand())];
      if(!m || !g.move(m)) throw new Error("Cannot generate opening");
      prefix.push(m);
    }
    const k=g.fen().split(" ").slice(0,4).join(" ");
    if(!seen.has(k)&&!g.isGameOver()){seen.add(k);result.push(prefix);}
  }
  return result;
}
class Engine {
  constructor(binary, isCandidate = false) {
    this.isCandidate=isCandidate;
    this.binary=path.resolve(binary); this.err=[]; this.tail=[]; this.waiting=null;
    this.child=spawn(this.binary,[],{stdio:["pipe","pipe","pipe"]});
    this.child.stdin.on("error",()=>{});
    this.lines=readline.createInterface({input:this.child.stdout});
    this.lines.on("line",line=>{
      this.tail.push(line); if(this.tail.length>30)this.tail.shift();
      if(this.waiting) {
        this.waiting.last.push(line); if(this.waiting.last.length>25)this.waiting.last.shift();
        if(this.waiting.match(line)){const w=this.waiting;this.waiting=null;clearTimeout(w.timer);w.resolve({line,tail:w.last});}
      }
    });
    this.child.stderr.on("data",b=>{this.err.push(String(b));if(this.err.length>15)this.err.shift();});
    this.child.on("exit",(code,signal)=>this.fail(new Error("Engine exit "+code+" "+signal)));
    this.child.on("error",e=>this.fail(e));
  }
  fail(e) {this.closed=true;if(this.waiting){const w=this.waiting;this.waiting=null;clearTimeout(w.timer);w.reject(e);}}
  cmd(s) {if(this.closed)throw new Error("Engine closed"); this.child.stdin.write(s+"\n");}
  expect(commands,match,ms=20000){
    if(this.waiting) throw new Error("Concurrent requests to one engine");
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.fail(new Error("Timeout: "+commands.at(-1)));this.child.kill("SIGKILL");},ms);
      this.waiting={match,resolve,reject,timer,last:[]};
      try {for(const c of commands)this.cmd(c);}catch(e){this.fail(e);}
    });
  }
  async init(){
    const x=await this.expect(["uci"],s=>s==="uciok");
    const y=await this.expect(["setoption name UCI_Variant value trapdoor","setoption name Threads value 1","setoption name Hash value 16","setoption name Use NNUE value false",...(this.isCandidate&&config.candidateKingUrgency!==null?["setoption name Trapdoor King Urgency value "+config.candidateKingUrgency]:[]),...(this.isCandidate&&config.candidateRimMaterial!==null?["setoption name Trapdoor Rim Material value "+config.candidateRimMaterial]:[]),"isready"],s=>s==="readyok");
    if(!y.tail.some(x=>x.startsWith("info string variant trapdoor "))) throw new Error("Engine did not confirm trapdoor UCI variant");
    return x.tail;
  }
  async search(moves){
    const a=await this.expect(["position startpos"+(moves.length?" moves "+moves.join(" "):""),"go nodes "+config.nodes],x=>x.startsWith("bestmove "));
    const deepest=a.tail.filter(x=>x.startsWith("info depth ")&&x.includes(" score ")).at(-1)??"";
    return {m:a.line.split(/\s+/)[1],depth:Number(deepest.match(/\bdepth (\d+)/)?.[1]??0),nodes:Number(deepest.match(/\bnodes (\d+)/)?.[1]??0)};
  }
  finish(){
    if(!this.closed){try{this.cmd("quit");}catch{}}
    this.lines.close();
    const timeout=setTimeout(()=>this.child.kill("SIGKILL"),400); timeout.unref();
  }
}
const suite=openings(config.openingSeed,config.pairCount);
const meta={...config,...evidence,openingMoves:suite,policy:"Shared branch rules referee, paired 6-ply prefixes, uppercase no binary forfeits as wins, unfinished at 240 ply recorded separately as capped draws."};
fs.writeFileSync(outfile+".meta.json",JSON.stringify(meta,null,2)+"\n",{flag:"wx"});
const fd=fs.openSync(outfile,"wx");
const takeStart=Date.now();
async function game(idx){
  const pair=idx>>1, candidateColor=idx%2===0?"w":"b", prefix=suite[pair];
  const moves=[...prefix], g=new TrapdoorGame(), a=new Engine(baseline), b=new Engine(candidate,true);
  const record={game:idx+1,opening:pair+1,candidateColor,prefix,prefixPly:prefix.length,moves,search:[]};
  let active=null;
  try{
    await Promise.all([a.init(),b.init()]);
    for(const m of prefix)if(!g.move(m))throw new Error("Invalid opening");
    while(!g.isGameOver()&&g.ply<config.maxPly){
      const isCandidate=g.turn()===candidateColor; active=isCandidate?b:a;
      const x=await active.search(moves); record.search.push({ply:g.ply+1,engine:isCandidate?"candidate":"baseline",...x});
      if(!g.move(x.m))throw new Error("Illegal engine move "+x.m+" at "+g.fen());
      moves.push(x.m);
    }
    record.winner=g.winner;
    record.reason=g.result?.status??"ply-cap";
    record.result=g.winner===null?"D":g.winner===candidateColor?"W":"L";
    record.swept=g.isSwept;
  } catch(e) {
    record.result="INVALID"; record.reason=e.message; record.engineTail=active?.tail; record.stderr=[...a.err,...b.err];
  } finally {a.finish();b.finish();}
  record.san=g.history();
  record.finalFen=g.fen();record.elapsedMs=Date.now()-takeStart;
  fs.writeSync(fd,JSON.stringify(record)+"\n");
  console.log(`game ${record.game}/${config.pairCount*2} pair ${pair+1}; branch ${candidateColor}: ${record.result} ${record.reason} at ply ${g.ply}`);
  return record;
}
(async()=>{
  let next=0;const out=[];
  await Promise.all(Array.from({length:config.concurrency},async()=>{while(next<config.pairCount*2){const i=next++;out[i]=await game(i);}}));
  fs.closeSync(fd);
  const tally=cat=>{const s=out.filter(cat);return Object.fromEntries(["W","D","L","INVALID"].map(r=>[r,s.filter(x=>x.result===r).length]));};
  const reasons={}; for(const g of out)reasons[g.reason]=(reasons[g.reason]??0)+1;
  const stats={total:tally(()=>true),asWhite:tally(g=>g.candidateColor==="w"),asBlack:tally(g=>g.candidateColor==="b"),reasons,elapsedMs:Date.now()-takeStart};
  fs.writeFileSync(outfile+".summary.json",JSON.stringify(stats,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify(stats));
})().catch(e=>{console.error(e);process.exitCode=1;});
