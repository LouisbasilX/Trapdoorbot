const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../client/engine-refs.js'),'utf8');
function helper(){const box={AbortSignal};vm.runInNewContext(src,box);return box.TrapdoorRefs;}
const branch=(name,sha='a'.repeat(40))=>({name,commit:{sha}});
test('confirmed Site list is preferred; fallback is not contacted',async()=>{
 const calls=[];const r=await helper().confirmed(async(url,opts)=>{calls.push([url,opts]);return Response.json({status:'confirmed',repository:'LouisbasilX/Trapdoorbot',refs:[{name:'main',sha:'a'.repeat(40)}]});});
 assert.equal(r.source,'site');assert.equal(r.mapping.get('main'),'a'.repeat(40));assert.equal(calls.length,1);
});
test('fallback fixed canonical URL, supports complete paging and caches success',async()=>{
 const calls=[];
 const api=helper();
 const get=async(url,options)=>{
  calls.push({url,options});
  if(url.startsWith('.'))return Response.json({status:'unavailable',refs:[]});
  const p=new URL(url);
  if(p.searchParams.get('page')==='1')return Response.json([branch('main')],{headers:{link:'<https://untrusted.example/leak>; rel="next"'}});
  return Response.json([branch('improve/trapdoor-rules-selfplay','b'.repeat(40))]);
 };
 const r=await api.confirmed(get,()=>1);
 assert.equal(r.source,'github');
 assert.equal(r.mapping.size,2);
 assert.equal(new URL(calls[1].url).host,'api.github.com');
 assert.equal(new URL(calls[2].url).searchParams.get('page'),'2'); // ignore server-supplied href
 for(const msg of calls){assert.equal(msg.options.credentials,'omit');assert.equal(msg.options.referrerPolicy,'no-referrer');assert(!msg.options.headers?.authorization);}
 const cached=await api.confirmed(get,()=>1000);
 assert.equal(cached.mapping.size,2);
 assert.equal(calls.length,4); // same-origin check only during positive cache
});
test('invalid, partial or rate limited enumerations are unverified, not empty/deletion',async()=>{
 for(const response of [
  Response.json([],{}),
  Response.json([branch('main','bogus')]),
  Response.json([{name:'main',commit:{sha:'b'.repeat(40)}},branch('main')]),
  Response.json(Array.from({length:100},(_,n)=>branch('branch-'+n))),
  Response.json({message:'rate limit'},{status:403}),
 ]){
   const r=await helper().confirmed(async(url)=>url.startsWith('.')?Response.json({status:'unavailable'}):response);
   assert.equal(r.mapping,null);
   assert.equal(r.fresh,false);
 }
});
