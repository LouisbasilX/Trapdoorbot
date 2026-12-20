'use strict';
/* No user data, credentials, referral path or server-provided URL is used here. */
globalThis.TrapdoorRefs=(()=>{
 const repo='LouisbasilX/Trapdoorbot';
 const upstream='https://api.github.com/repos/'+repo+'/branches?per_page=100&page=';
 let cache=null;
 const validName=n=>typeof n==='string'&&n.length>0&&n.length<=240&&!/[\x00-\x20\x7f\\~^:?*\[\]]/.test(n);
 const validSha=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
 function parse(values,gh=false){
   if(!Array.isArray(values))return null;
   const rows=new Map();
   for(const r of values){
     const sha=gh?r?.commit?.sha:r?.sha;
     if(!validName(r?.name)||!validSha(sha)||rows.has(r.name))return null;
     rows.set(r.name,sha);
   }
   return rows;
 }
 async function confirmed(fetchImpl=globalThis.fetch,now=Date.now){
   const noSecret={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'};
   try{
     const r=await fetchImpl('./api/engine-refs',{...noSecret,signal:AbortSignal.timeout(4200)});
     const body=r.ok?await r.json():null;
     if(body?.status==='confirmed'&&(!body.repository||body.repository===repo)){
       const mapping=parse(body.refs);
       if(mapping?.size)return {mapping,source:'site',fresh:true};
     }
   }catch{}
   if(cache&&cache.expire>now())return cache.result;
   const mapping=new Map();
   try{
     const signal=AbortSignal.timeout(6000);
     for(let page=1;page<=4;page++){
       const r=await fetchImpl(upstream+page,{...noSecret,signal,headers:{accept:'application/vnd.github+json'}});
       if(!r.ok)throw Error('GitHub not available');
       const body=await r.json();
       const rows=parse(body,true);
       if(!rows||rows.size>100)throw Error('Invalid refs');
       for(const [name,sha] of rows){
         if(mapping.has(name))throw Error('Duplicate refs');
         mapping.set(name,sha);
       }
       const more=(r.headers.get('link')??'').split(',').some(s=>/;\s*rel="next"\s*$/.test(s.trim()));
       if(!more){
         if(rows.size===100||!mapping.size)throw Error('Ambiguous or empty enumeration');
         const result={mapping,source:'github',fresh:true};
         cache={result,expire:now()+60000};
         return result;
       }
       if(!rows.size)throw Error('Invalid pagination');
     }
   }catch{}
   const result={mapping:null,source:'unavailable',fresh:false};
   cache={result,expire:now()+15000};
   return result;
 }
 return {confirmed};
})();
