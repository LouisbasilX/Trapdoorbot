import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const SITE=process.argv[2]??'dist/integration/server/index.js';
const runtime=new Miniflare(convertV4MiniflareOptions({ name:'trapdoor-playtest', modules:[{type:'ESModule',path:'playtest.mjs',contents:await readFile(resolve(SITE),'utf8')}], compatibilityDate:'2026-01-02', d1Databases:{ DB:'trapdoor-rooms-local-test' } }));
try {
  const db=await runtime.getD1Database('DB');
  for (const migration of ['0001_trapdoor_rooms.sql','0002_trapdoor_clocks_and_elo.sql']) {
    const schema=await readFile('drizzle/'+migration,'utf8');
    for(const statement of schema.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
  const origin='http://trapdoor-playtest.local';
  const client=(identity)=>async(path,payload,extra={})=>{
    const method=payload===undefined?'GET':'POST';
    const headers={'origin':origin,...extra};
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

  // Verify Worker routes, actual D1 math and migration trigger, not just SQLite adapter.
  const registered=await request('/api/players',{});
  const other=await request('/api/players',{});
  assert.equal(registered.status,201);assert.equal(other.status,201);
  assert.equal(registered.result.player.rating,1200);
  const rhostResponse=await request('/api/rooms',{rated:true,timeControl:'1+0'},{'x-player-token':registered.result.token});
  assert.equal(rhostResponse.status,201);
  const rhost=rhostResponse.result;
  const preview=await request('/api/rooms/preview',{room:rhost.room});
  assert.equal(preview.result.rated,true);assert.equal(preview.result.joinable,true);
  const consent=await request('/api/rooms/join',{room:rhost.room,rated:true},{'x-player-token':other.result.token});
  assert.equal(consent.status,200);let rguest=consent.result;
  assert.equal(rguest.state.clock.running,'w');
  assert.equal((await client(rhost)('/api/rooms/moves',{uci:'e2e4',version:1})).status,200);
  assert.equal((await client(rguest)('/api/rooms/moves',{uci:'e7e5',version:2})).status,200);
  const oldGuest=rguest;
  const recovered=await request('/api/rooms/reconnect',{room:rhost.room},{'x-player-token':other.result.token});
  assert.equal(recovered.status,200);rguest=recovered.result;
  assert.equal((await client(oldGuest)('/api/rooms')).status,401);
  const finished=await client(rhost)('/api/rooms/resign',{version:3});
  assert.equal(finished.status,200,JSON.stringify(finished.result));assert.equal(finished.result.state.result.status,'resignation');
  assert.equal(finished.result.state.rating.whiteDelta,-16);
  assert.equal(finished.result.state.rating.blackDelta,16);
  assert.equal((await client(rhost)('/api/rooms/resign',{version:3})).status,409);
  const ranks=await request('/api/ratings');
  assert.deepEqual(ranks.result.players.map(p=>p.rating),[1216,1184]);
  const readPlayer=await request('/api/players',undefined,{'authorization':'Bearer '+other.result.token});
  assert.equal(readPlayer.result.player.rating,1216);
  assert.equal(readPlayer.result.player.token,undefined);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').first()).n,1);
  const tHostResponse=await request('/api/rooms',{rated:true,timeControl:'1+0'},{'x-player-token':registered.result.token});
  assert.equal(tHostResponse.status,201);
  const tHost=tHostResponse.result;
  const tGuest=(await request('/api/rooms/join',{room:tHost.room,rated:true},{'x-player-token':other.result.token})).result;
  assert.equal((await client(tHost)('/api/rooms/moves',{uci:'d2d4',version:1})).status,200);
  assert.equal((await client(tGuest)('/api/rooms/moves',{uci:'d7d5',version:2})).status,200);
  await db.prepare('UPDATE trapdoor_rooms SET clock_at=? WHERE code=?').bind(Date.now()-65_000,tHost.room).run();
  const expired=await Promise.all([client(tHost)('/api/rooms'),client(tGuest)('/api/rooms')]);
  assert.ok(expired.every(x=>x.result.state.result.status==='timeout'));
  assert.ok(expired.every(x=>x.result.state.clock.whiteMs===0));
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').first()).n,2);
  console.log('Native Workerd confirms both D1 SQL migrations and exactly-once Elo for resignation plus concurrent timeout, public ranking, rotated reconnect and timed creation.');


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

