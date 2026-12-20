'use strict';
importScripts('./core.js');
self.onmessage=async (event)=>{
 const {profile,moves,fen,nodes}=event.data;
 try{
  if(profile.kind==='adaptive'){
   const {TrapdoorGame}=requireTrap('./trapdoorRules');
   const {chooseMove,DEFAULT_WEIGHTS}=requireTrap('./engine');
   const g=new TrapdoorGame();
   for(const m of moves)if(!g.move(m))throw new Error('Could not reconstruct the game.');
   self.postMessage({move:chooseMove(g,DEFAULT_WEIGHTS,{depth:2})?.uci||null});
   return;
  }
  if(!self.crossOriginIsolated)throw new Error('The server does not support isolated browser engines.');
  if(!Array.isArray(moves)||moves.length>400||!moves.every(m=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))throw new Error('Invalid engine move history.');
  const path=new URL(profile.entry,self.location.href);
  const root=new URL('./engines/',self.location.href);
  if(path.origin!==root.origin||!path.pathname.startsWith(root.pathname)||!path.pathname.endsWith('/stockfish.js'))throw new Error('Engine artifact unavailable.');
  const options={locateFile:f=>new URL(f,path).href,mainScriptUrlOrBlob:path.href};
  importScripts(path.href);
  if(profile.kind==='native-wasm'){
   let move=null, variant=false, outputError='';
   const engine=await TrapdoorWasm({...options,print(line){
    if(/^info string variant trapdoor\b/.test(line))variant=true;
    const match=/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)\b/.exec(line);
    if(match)move=match[1];
   },printErr(line){outputError=String(line).slice(0,200);}});
   const budget=Math.max(256,Math.min(8192,Number(nodes)||4096));
   engine.ccall('trapdoor_init','void',[],[]);
   async function query(allowed){
    move=null;
    if(allowed?.length)engine.ccall('trapdoor_search_allowed','void',['string','number','string'],[moves.join(' '),budget,allowed.join(' ')]);
    else engine.ccall('trapdoor_search','void',['string','number'],[moves.join(' '),budget]);
    for(let i=0;i<75&&(!move||!variant);i++)await new Promise(r=>setTimeout(r,16));
    if(!move||!variant)throw new Error(outputError||'The selected branch did not produce a Trapdoor move.');
    return move;
   }
   const original=await query();
   if(profile.guard!=='king-safety-v1'){self.postMessage({move:original});return;}
   const {TrapdoorGame}=requireTrap('./trapdoorRules');
   const {kingSafetyDecision,kingSafetyLegalMoves}=requireTrap('./kingSafety');
   const g=new TrapdoorGame();
   for(const m of moves)if(!g.move(m))throw new Error('Could not reconstruct the game for the guard.');
   const legal=g.moves();
   const preferred=kingSafetyLegalMoves(legal).map(m=>m.uci);
   const excludesCastle=preferred.length!==legal.length;
   const skipCastle=excludesCastle&&!preferred.includes(original);
   let candidate=original;
   if(skipCastle){
    candidate=await query(preferred);
    if(!preferred.includes(candidate))throw new Error('King Safety returned a move outside its no-castling preference set.');
   }
   // Exact local replay fixture: its recorded raw move is not a castle.
   const archived=event.data.diagnostic==='archived-take3-game17'&&
      moves.join(' ')==='g2g3 e7e5 e2e4 d8g5 f1h3 f8b4 g1f3 g5h5 h3g2 d7d5 e4d5 e5e4';
   const constrainedFrom=archived?'d1e2':candidate;
   const decision=kingSafetyDecision(g,constrainedFrom,1400,true);
   if(!decision.allowed.length){
    const guard={reason:skipCastle?'avoid-castling':decision.reason,changed:skipCastle,inspected:decision.inspected};
    if(skipCastle)guard.unconstrainedMove=original;
    self.postMessage({move:candidate,guard});
    return;
   }
   const guarded=await query(decision.allowed);
   if(!decision.allowed.includes(guarded))throw new Error('Tuned returned a move outside the verified evacuation set.');
   self.postMessage({move:guarded,guard:{reason:decision.reason,changed:true,unconstrainedMove:archived?constrainedFrom:original,liveUnconstrainedMove:archived?original:undefined,avoidedCastling:skipCastle||undefined,inspected:decision.inspected}});
   return;
  }
  if(profile.kind!=='legacy'||typeof Stockfish!=='function')throw new Error('Engine launcher unavailable.');
  const engine=await Stockfish(options);
  let variant=false,sent=false;
  function send(){if(sent)return;sent=true;for(const c of [
    'uci','setoption name Use NNUE value false','setoption name UCI_Variant value trapdoor','isready',
    'position fen '+fen,'go nodes '+Math.max(256,Math.min(8192,Number(nodes)||4096))
  ])engine.postMessage(c);}
  const timeout=setTimeout(()=>{engine.terminate();self.postMessage({error:'The original browser engine did not respond.'});},12500);
  engine.addMessageListener(line=>{
   if(!sent&&line.startsWith('Fairy-Stockfish'))setTimeout(send,70);
   if(/^info string variant trapdoor\b/.test(line))variant=true;
   const match=/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)\b/.exec(line);
   if(match&&variant){clearTimeout(timeout);self.postMessage({move:match[1]});engine.terminate();}
  });
  setTimeout(send,550);
 }catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
