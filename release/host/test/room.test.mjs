import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { route } from '../dist/server/index.js';
import { TrapdoorGame } from '../dist/server/referee.js';

const fixture=readFileSync(new URL('../drizzle/0001_trapdoor_rooms.sql',import.meta.url),'utf8');
class D1Like {
  db=new DatabaseSync(':memory:');
  constructor(){this.db.exec(fixture);}
  prepare(sql){
    const command=this.db.prepare(sql);
    return {bind:(...args)=>({
      first: async()=>command.get(...args)??null,
      run: async()=>({meta:{changes:command.run(...args).changes}})
    })};
  }
}
function clients(db = new D1Like(), now=()=>1700000000000) {
  const origin='https://playtest.example';
  const client=(credentials=null)=>async(path,options={})=>{
    const method=options.method ?? (options.data===undefined?'GET':'POST');
    const headers={...options.headers};
    if (options.data!==undefined) headers['content-type']??='application/json';
    if (credentials) {
      headers.authorization='Bearer '+credentials.token;
      headers['x-room-code']=credentials.room;
    }
    const request=new Request(origin+path,{method,headers,body:options.data!==undefined?JSON.stringify(options.data):undefined});
    const response=await route(request,{DB:db},{clock:now,fetcher:options.fetcher});
    return {status:response.status,headers:response.headers,data:await response.json()};
  };
  return {db,client};
}
const fixtureGames=(take)=>readFileSync(new URL('../../trapdoor-branch/benchmarks/take-0'+take+'/games.jsonl',import.meta.url),'utf8').trim().split('\n').map(line=>JSON.parse(line));
async function humanRoom(client,hints=false,both=false){
  const {data:host,status}=await client()('/api/rooms',{data:{mode:'human',hints}});
  assert.equal(status,201);
  const {data:guest}=await client()('/api/rooms/join',{data:{room:host.room,hints:both}});
  return {host,guest};
}

test('independent seats see shared ordered state; one vote does not enable practice hints',async()=>{
  const {db,client}=clients();
  const created=await client()('/api/rooms',{data:{mode:'human',hints:true}});
  assert.equal(created.status,201);
  const host=created.data;
  assert.equal(host.state.phase,'waiting');
  assert.equal(host.state.hints,false);
  assert.match(host.room,/^[2-9A-HJ-NP-Z]{16}$/);
  assert.match(host.token,/^[0-9a-f]{64}$/);
  const stored=db.db.prepare('SELECT host_hash FROM trapdoor_rooms WHERE code=?').get(host.room);
  assert.notEqual(stored.host_hash,host.token);
  assert.equal((await client(host)('/api/rooms/moves',{data:{uci:'e2e4',version:0}})).status,409);
  assert.equal((await client()('/api/rooms')).status,401);
  const joined=await client()('/api/rooms/join',{data:{room:host.room,hints:false}});
  const guest=joined.data;
  assert.equal(guest.role,'b');assert.notEqual(guest.token,host.token);
  assert.equal(guest.state.hints,false);assert.equal(guest.state.phase,'active');
  assert.equal(guest.state.version,1);
  assert.equal((await client()('/api/rooms/join',{data:{room:host.room}})).status,409);
  assert.equal((await client(guest)('/api/rooms/moves',{data:{uci:'e7e5',version:1}})).status,403);
  const white=await client(host)('/api/rooms/moves',{data:{uci:'e2e4',version:1}});
  assert.equal(white.status,200);
  assert.deepEqual(white.data.state.moves,['e2e4']);
  const observed=await client(guest)('/api/rooms');
  assert.deepEqual(observed.data.state,white.data.state);
  assert.equal(observed.headers.get('cache-control'),'no-store');
  assert.equal(observed.headers.get('referrer-policy'),'no-referrer');
  assert.equal(observed.data.token,undefined);
  const stale=await client(guest)('/api/rooms/moves',{data:{uci:'e7e5',version:1}});
  assert.equal(stale.status,409);
  assert.equal(stale.data.state.version,2);
  const illegal=await client(guest)('/api/rooms/moves',{data:{uci:'e7e4',version:2}});
  assert.equal(illegal.status,422);
  const valid=await client(guest)('/api/rooms/moves',{data:{uci:'e7e5',version:2}});
  assert.equal(valid.status,200);
  const hostState=await client(host)('/api/rooms');
  assert.deepEqual(hostState.data.state.moves,['e2e4','e7e5']);
});

test('hints require both humans, tokens cannot cross rooms, and invalid boundaries are rejected',async()=>{
  const {client}=clients();
  const a=await humanRoom(client,true,true);
  const b=await humanRoom(client,false,false);
  assert.equal(a.guest.state.hints,true);
  assert.equal(b.guest.state.hints,false);
  assert.equal((await client({room:a.host.room,token:b.host.token})('/api/rooms')).status,401);
  assert.equal((await client()('/api/rooms',{data:{},headers:{origin:'https://foreign.example'}})).status,403);
  assert.equal((await client()('/api/rooms',{data:{mode:'human',abc:'x'.repeat(2000)}})).status,413);
  assert.equal((await client()('/api/rooms',{data:{},headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'https://example.com',blackEngine:'baseline'}})).status,400);
  assert.equal((await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'tuned',blackEngine:'tuned',whiteEngineCommit:'oops'}})).status,400);
});

test('competing joins and same-version writes have exactly one winner',async()=>{
  const {client}=clients();
  const {data:host}=await client()('/api/rooms',{data:{}});
  const joins=await Promise.all([client()('/api/rooms/join',{data:{room:host.room}}),client()('/api/rooms/join',{data:{room:host.room}})]);
  assert.deepEqual(joins.map(x=>x.status).sort(),[200,409]);
  const moves=await Promise.all([client(host)('/api/rooms/moves',{data:{version:1,uci:'e2e4'}}),client(host)('/api/rooms/moves',{data:{version:1,uci:'d2d4'}})]);
  assert.deepEqual(moves.map(x=>x.status).sort(),[200,409]);
  assert.equal((await client(host)('/api/rooms')).data.state.moves.length,1);
});

test('same-model watch host publishes both colors; independent spectator cannot submit even valid moves',async()=>{
  const {client}=clients();
  const {data:host}=await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'tuned',blackEngine:'tuned',hints:true,whiteEngineCommit:'a'.repeat(40),blackEngineCommit:'a'.repeat(40)}});
  const {data:spectator}=await client()('/api/rooms/join',{data:{room:host.room,hints:true}});
  assert.equal(spectator.role,'spectator');
  assert.equal(spectator.state.whiteEngine,'tuned');
  assert.equal(spectator.state.blackEngine,'tuned');
  assert.equal(spectator.state.whiteEngineCommit,'a'.repeat(40));
  assert.equal(spectator.state.hints,false);
  assert.equal((await client(spectator)('/api/rooms/moves',{data:{version:1,uci:'e2e4'}})).status,403);
  let revision=1;
  for (const uci of ['d2d4','d7d5','c1f4','c8f5']) {
    const result=await client(host)('/api/rooms/moves',{data:{version:revision,uci}});
    assert.equal(result.status,200);
    assert.equal(result.data.state.version,++revision);
    assert.deepEqual((await client(spectator)('/api/rooms')).data.state,result.data.state);
  }
});

test('expired rooms reject moves and remove expired storage when room service next creates a room',async()=>{
  let now=400_000_000;
  const {db,client}=clients(new D1Like(),()=>now);
  const {host}=await humanRoom(client);
  now+=6*60*60*1000+1;
  assert.equal((await client(host)('/api/rooms')).status,410);
  assert.equal((await client()('/api/rooms/join',{data:{room:host.room}})).status,404);
  await client()('/api/rooms',{data:{}});
  assert.equal(db.db.prepare('SELECT COUNT(*) AS count FROM trapdoor_rooms').get().count,1);
});

test('room resume preserves threefold repetition and blocks play after result',async()=>{
  const {client}=clients();
  const {host,guest}=await humanRoom(client);
  let revision=1;
  for (const uci of ['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']) {
    const who=revision%2?host:guest;
    const played=await client(who)('/api/rooms/moves',{data:{version:revision,uci}});
    assert.equal(played.status,200);
    revision++;
  }
  const final=(await client(host)('/api/rooms')).data.state;
  assert.equal(final.result.status,'threefold-repetition');
  assert.equal((await client(host)('/api/rooms/moves',{data:{uci:'e2e4',version:revision}})).status,409);
});

test('room crossing ply 24 checks exact 6x6 rules, blocks rim movement and agrees across two clients',async()=>{
  const rounds=fixtureGames(3);
  const match=rounds.find(x=>x.moves.length>26 && x.swept);
  assert.ok(match);
  const {client}=clients();
  const {host,guest}=await humanRoom(client);
  let revision=1;
  for (const uci of match.moves.slice(0,24)) {
    const who=revision%2?host:guest;
    const played=await client(who)('/api/rooms/moves',{data:{version:revision,uci}});
    assert.equal(played.status,200);
    revision++;
  }
  const a=(await client(host)('/api/rooms')).data.state,b=(await client(guest)('/api/rooms')).data.state;
  assert.deepEqual(a,b);
  assert.equal(a.moves.length,24);
  const g=new TrapdoorGame(); for (const uci of a.moves) assert.ok(g.move(uci));
  assert.equal(g.isSwept,true);
  assert.equal(g.board().flat().filter(p=>p&&(/[ah]/.test(p.square[0]) || /[18]/.test(p.square[1]))).length,0);
  const illegal=await client(host)('/api/rooms/moves',{data:{version:revision,uci:'b2a3'}});
  assert.equal(illegal.status,422);
  const next=await client(host)('/api/rooms/moves',{data:{version:revision,uci:match.moves[24]}});
  assert.equal(next.status,200);
});

test('checkpoint referee agrees with full history for all recorded moves from 180 real match games',()=>{
  let checked=0;
  for(const round of [1,2,3]) for(const match of fixtureGames(round)) {
    const g=new TrapdoorGame();
    let state=g.roomPositionCounts(),fen=g.fen();
    for(const uci of match.moves) {
      const resumed=TrapdoorGame.resumeRoom(fen,state);
      assert.ok(resumed.move(uci), String(match.game)+': '+uci);
      assert.ok(g.move(uci), String(match.game)+': '+uci);
      assert.equal(resumed.fen(),g.fen());
      assert.deepEqual(resumed.result,g.result);
      assert.equal(resumed.isSwept,g.isSwept);
      assert.deepEqual(resumed.roomPositionCounts(),g.roomPositionCounts());
      state=resumed.roomPositionCounts(); fen=resumed.fen();checked++;
    }
    assert.equal(fen,match.finalFen);
  }
  assert.ok(checked>4000);console.log('Verified checkpoint moves:',checked);
});

test('GitHub branch refs come only from canonical endpoint, cache, and fail closed on upstream error',async()=>{
  let calls=0,now=Date.now()+1000_000;
  const entries=[{name:'main',commit:{sha:'a'.repeat(40)}},{name:'improve/test',commit:{sha:'b'.repeat(40)}}];
  const {client}=clients(undefined,()=>now);
  const fetcher=async(url,request)=>{
    calls++;
    assert.match(url,/^https:\/\/api\.github\.com\/repos\/LouisbasilX\/Trapdoorbot\/branches\?per_page=100&page=1$/);
    assert.equal(request.redirect,'error');
    assert.ok(!('authorization' in request.headers));
    return Response.json(entries);
  };
  const start=await client()('/api/engine-refs',{fetcher});
  assert.deepEqual(start.data.refs,[{name:'main',sha:'a'.repeat(40)},{name:'improve/test',sha:'b'.repeat(40)}]);
  assert.equal(start.data.status,'confirmed');
  assert.equal((await client()('/api/engine-refs',{fetcher})).data.status,'confirmed');
  assert.equal(calls,1);
  now+=61_000;
  const unavailable=await client()('/api/engine-refs',{fetcher:async()=>new Response(null,{status:429})});
  assert.equal(unavailable.data.status,'unavailable');
  assert.deepEqual(unavailable.data.refs,[]);
});

test('GitHub registry does not follow upstream-supplied off-domain pagination URLs',async()=>{
  const now=Date.now()+2000_000,pages=[];
  const {client}=clients(undefined,()=>now);
  const verified=await client()('/api/engine-refs',{fetcher:async(url)=>{
    pages.push(url);
    if(pages.length===1) return Response.json([{name:'main',commit:{sha:'c'.repeat(40)}}],{headers:{link:'<https://invalid.example/pagination>; rel="next"'}});
    return Response.json([{name:'improve/test',commit:{sha:'d'.repeat(40)}}]);
  }});
  assert.equal(verified.data.status,'confirmed');
  assert.equal(pages.length,2);
  assert.match(pages[1],/^https:\/\/api\.github\.com\/repos\/LouisbasilX\/Trapdoorbot\/branches\?per_page=100&page=2$/);
});

test('default Worker wraps asset responses with no-referrer without stripping COOP/COEP',async()=>{
  const res=await worker.fetch(new Request('https://playtest.example/'),{ASSETS:{fetch:async()=>new Response('game',{headers:{
    'cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp'
  }})}});
  assert.equal(await res.text(),'game');
  assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  assert.equal(res.headers.get('cross-origin-opener-policy'),'same-origin');
  assert.equal(res.headers.get('cross-origin-embedder-policy'),'require-corp');
});

