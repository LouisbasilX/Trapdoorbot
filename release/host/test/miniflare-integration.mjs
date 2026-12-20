import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const SITE=process.argv[2]??'../trapdoor-site-source/dist/server/index.js';
const runtime=new Miniflare(convertV4MiniflareOptions({ name:'trapdoor-playtest', modules:[{type:'ESModule',path:'playtest.mjs',contents:await readFile(resolve(SITE),'utf8')}], compatibilityDate:'2026-01-02', d1Databases:{ DB:'trapdoor-rooms-local-test' } }));
try {
  const db=await runtime.getD1Database('DB');
  const schema=await readFile('drizzle/0001_trapdoor_rooms.sql','utf8');
  for(const statement of schema.split('--> statement-breakpoint')) await db.prepare(statement.trim()).run();
  const origin='http://trapdoor-playtest.local';
  const client=(identity)=>async(path,payload)=>{
    const method=payload===undefined?'GET':'POST';
    const headers={'origin':origin};
    if(identity){headers.authorization='Bearer '+identity.token;headers['x-room-code']=identity.room;}
    if(payload!==undefined)headers['content-type']='application/json';
    const response=await runtime.dispatchFetch(origin+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)});
    return {status:response.status,result:await response.json(),headers:response.headers};
  };
  const request=client();
  const hostResponse=await request('/api/rooms',{mode:'watch',whiteEngine:'tuned',blackEngine:'tuned',whiteEngineCommit:'a'.repeat(40),blackEngineCommit:'a'.repeat(40)});
  assert.equal(hostResponse.status,201);
  const host=hostResponse.result;
  const guestResponse=await request('/api/rooms/join',{room:host.room});
  assert.equal(guestResponse.status,200);
  const guest=guestResponse.result;
  assert.equal(guest.role,'spectator');
  assert.equal(guest.state.whiteEngineCommit,'a'.repeat(40));
  assert.equal((await client(guest)('/api/rooms/moves',{version:1,uci:'e2e4'})).status,403);
  assert.equal((await client(host)('/api/rooms/moves',{version:0,uci:'e2e4'})).status,409);
  assert.equal((await client(host)('/api/rooms/moves',{version:1,uci:'e2e6'})).status,422);
  for(const [n,uci] of ['e2e4','e7e5','d2d4','e5d4'].entries()){
    const move=await client(host)('/api/rooms/moves',{version:n+1,uci});
    assert.equal(move.status,200);
    assert.deepEqual((await client(guest)('/api/rooms')).result.state,move.result.state);
  }
  const html=await runtime.dispatchFetch(origin+'/');
  assert.equal(html.status,200);assert.equal(html.headers.get('referrer-policy'),'no-referrer');
  assert.equal(html.headers.get('cross-origin-opener-policy'),'same-origin');
  assert.equal(html.headers.get('cross-origin-embedder-policy'),'require-corp');
  const wasm=await runtime.dispatchFetch(origin+'/engines/tuned/5586f02aae08/stockfish.wasm');
  assert.equal(wasm.status,200);
  assert.equal(wasm.headers.get('content-type'),'application/wasm');
  const bytes=Buffer.from(await wasm.arrayBuffer());
  assert.equal(bytes.subarray(0,4).toString('hex'),'0061736d');
  console.log('Cloudflare local Worker + actual D1 engine verified: host/spectator synchronized four writes, stale/illegal/read-only protected, COOP/COEP/referrer and browser WASM bytes.');
} finally { await runtime.dispose(); }

