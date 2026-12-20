/* Optional experiment: finite tactical proof through the drop. No engine scoring. */
(function(root){
  'use strict';
  const UNKNOWN=[-1,1];
  const isInterior=s=>/^[b-g][2-7]$/.test(s);
  const isCastle=m=>m.flags.includes('k')||m.flags.includes('q');
  const playable=(list,avoid)=>{const any=avoid?list.filter(m=>!isCastle(m)):list;return any.length?any:list;};
  function score(g,us){
    if(g.result?.winner)return g.result.winner===us?1:-1;
    if(g.result||g.isSwept)return 0;
    return null;
  }
  const order=(moves,us)=>moves.slice().sort((a,b)=>
    (Number(b.piece==='k'&&isInterior(b.to))-Number(a.piece==='k'&&isInterior(a.to)))*16+
    (Number(!!b.captured) - Number(!!a.captured))*4 || a.uci.localeCompare(b.uci));
  const better=(ours,a,b)=>ours?Math.max(a,b):Math.min(a,b);
  function prove(g,us,b,opt){
    if(b.left<=0)return UNKNOWN;
    b.left--;
    const done=score(g,us);
    if(done!==null)return [done,done];
    if(g.pliesUntilSweep<1)return UNKNOWN;
    const own=g.turn()===us;
    let lo=own?-1:1,hi=lo;
    const moves=order(playable(g.moves(),own&&opt.avoidCastling),us);
    if(!moves.length)return UNKNOWN;
    for(const m of moves){
      if(!g.move(m.uci))return UNKNOWN;
      let child;
      try{child=prove(g,us,b,opt);}finally{g.undo();}
      lo=better(own,lo,child[0]);hi=better(own,hi,child[1]);
      if(own&&lo===1)return [1,1];
      if(!own&&hi===-1)return [-1,-1];
      if(!b.left)return own?[lo,1]:[-1,hi];
    }
    return [lo,hi];
  }
  function evaluateRoot(g,us,m,b,opt){
    if(!g.move(m.uci))return UNKNOWN;
    try{return prove(g,us,b,opt);}finally{g.undo();}
  }
  function trapTacticsDecision(game,picked,options={}){
    const cap=Math.max(0,Math.min(3000,Math.trunc(options.cap??1300)||0));
    const budget={left:cap}, limit=game.pliesUntilSweep;
    const result=(reason,allowed=[],initial=null)=>({reason,allowed,inspected:cap-budget.left,initial});
    if(game.isGameOver()||game.isSwept||limit<1||limit>3||!cap)return result('tactical-keep');
    const own=game.turn(),moves=playable(game.moves(),!!options.avoidCastling),base=moves.find(m=>m.uci===picked);
    if(!base||moves.length<2)return result('tactical-keep');
    const g=game.clone(), initial=evaluateRoot(g,own,base,budget,options);
    if(initial[0]===1)return result('keep-proved-trap',[],initial);
    const safe=[];
    for(const m of order(moves,own)){
      if(!budget.left||m.uci===base.uci)continue;
      const proof=evaluateRoot(g,own,m,budget,options);
      if(proof[0]===1)return result('force-win-by-drop',[m.uci],initial);
      if(initial[1]===-1&&proof[0]>=0){safe.push(m.uci);if(safe.length>=3)break;}
    }
    if(safe.length)return result('evade-forced-drop-loss',safe,initial);
    return result(budget.left?'tactical-keep':'tactical-proof-budget',[],initial);
  }
  const api={trapTacticsDecision};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.TrapdoorTactics=api;
})(typeof self==='undefined'?globalThis:self);
