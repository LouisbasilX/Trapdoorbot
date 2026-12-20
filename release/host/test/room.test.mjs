import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import test from 'node:test';
import {eloResultSql,eloDelta} from '../elo-thresholds.mjs';
import worker from '../dist/server/index.js';
import { route } from '../dist/server/index.js';
import { TrapdoorGame } from '../dist/server/referee.js';

const fixture=readFileSync(new URL('../drizzle/0001_trapdoor_rooms.sql',import.meta.url),'utf8');
const ratedFixture=readFileSync(new URL('../drizzle/0002_trapdoor_clocks_and_elo.sql',import.meta.url),'utf8');
class D1Like {
  db=new DatabaseSync(':memory:');
  constructor(migrate=true){this.db.exec(fixture);if(migrate)this.db.exec(ratedFixture);}
  prepare(sql){
    const command=this.db.prepare(sql);
    const bind=(...args)=>({
      first: async()=>command.get(...args)??null,
      run: async()=>({meta:{changes:command.run(...args).changes}}),
      all: async()=>({results:command.all(...args)}),
    });
    return {bind,...bind()};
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
const fixtureGames=(take)=>readFileSync(resolve(process.env.TRAPDOOR_BENCHMARKS??'../../../trapdoor-branch/benchmarks','take-0'+take,'games.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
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


const authPlayer=p=>({'x-player-token':p.token});
const playerBearer=p=>({authorization:'Bearer '+p.token});
async function getPlayer(client, identity) {
  const ans=await client()('/api/players',{headers:playerBearer(identity)});
  assert.equal(ans.status,200);
  assert.equal(ans.data.token,undefined);
  assert.equal(ans.data.player.id,undefined);
  return ans.data.player;
}
async function newIdentity(client) {
  const answer=await client()('/api/players',{data:{}});
  assert.equal(answer.status,201);
  assert.equal(answer.data.player.rating,1200);
  assert.match(answer.data.player.label,/^Player-[2-9A-HJ-NP-Z]{8}$/);
  return answer.data;
}
async function ratedRoom(client,a,b,timeControl='untimed') {
  const opened=await client()('/api/rooms',{data:{mode:'human',rated:true,timeControl,hints:false},headers:authPlayer(a)});
  assert.equal(opened.status,201);
  const host=opened.data;
  const joined=await client()('/api/rooms/join',{data:{room:host.room,rated:true,hints:false},headers:authPlayer(b)});
  assert.equal(joined.status,200);
  return {host,guest:joined.data};
}
async function playMoves(client,host,guest,turns,revision=1) {
  let state;
  for(const uci of turns){
    const response=await client(revision%2===1?host:guest)('/api/rooms/moves',{data:{uci,version:revision}});
    assert.equal(response.status,200,JSON.stringify({uci,answer:response.data}));
    state=response.data.state; revision=state.version;
  }
  return state;
}

test('old untimed rooms created before migration remain usable and unrated',async()=>{
  const db=new D1Like(false);
  db.db.prepare('INSERT INTO trapdoor_rooms(code,host_hash,mode,fen,position_counts,created_at,expires_at) VALUES (?,?,?,?,?,?,?)')
    .run('2222222222222222','ignored','human',new TrapdoorGame().fen(),JSON.stringify(new TrapdoorGame().roomPositionCounts()),0,1_701_000_000_000);
  db.db.exec(ratedFixture);
  const {client}=clients(db);
  const peek=await client()('/api/rooms/preview',{data:{room:'2222222222222222'}});
  assert.deepEqual(peek.data,{mode:'human',rated:false,timeControl:'untimed',phase:'waiting',hints:false,joinable:true});
  const guest=await client()('/api/rooms/join',{data:{room:'2222222222222222'}});
  assert.equal(guest.status,200);
  assert.equal(guest.data.state.clock,null);
  assert.equal(guest.data.state.rating,null);
});

test('server clock waits for the guest, uses epoch milliseconds, and adds increment only to valid moves',async()=>{
  let now=1_700_000_000_000;
  const {client}=clients(undefined,()=>now);
  const {data:host}=await client()('/api/rooms',{data:{timeControl:'3+2'}});
  assert.deepEqual(host.state.clock,{whiteMs:180000,blackMs:180000,running:null,serverNow:now,incrementMs:2000});
  now+=15_000;
  assert.equal((await client(host)('/api/rooms')).data.state.clock.whiteMs,180000);
  const {data:guest}=await client()('/api/rooms/join',{data:{room:host.room}});
  assert.deepEqual(guest.state.clock,{whiteMs:180000,blackMs:180000,running:'w',serverNow:now,incrementMs:2000});
  now+=1500;
  assert.equal((await client(host)('/api/rooms')).data.state.clock.whiteMs,178500);
  const illegal=await client(host)('/api/rooms/moves',{data:{version:1,uci:'a1a4'}});
  assert.equal(illegal.status,422);
  now+=500;
  const white=await client(host)('/api/rooms/moves',{data:{uci:'e2e4',version:1}});
  assert.equal(white.status,200);
  assert.deepEqual(white.data.state.clock,{whiteMs:180000,blackMs:180000,running:'b',serverNow:now,incrementMs:2000});
  now+=4000;
  const black=await client(guest)('/api/rooms/moves',{data:{uci:'e7e5',version:2}});
  assert.equal(black.status,200);
  assert.deepEqual(black.data.state.clock,{whiteMs:180000,blackMs:178000,running:'w',serverNow:now,incrementMs:2000});
  const watch=await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'baseline',blackEngine:'adaptive',timeControl:'3+2'}});
  assert.equal(watch.status,400);
});

test('rated games require distinct authentic identities, mutual opt-in, and no hints',async()=>{
  const {client,db}=clients();
  const hostId=await newIdentity(client), guestId=await newIdentity(client);
  assert.equal((await getPlayer(client,hostId)).label,hostId.player.label);
  assert.equal((await client()('/api/ratings')).data.players.length,0);
  const stored=db.db.prepare('SELECT token_hash FROM trapdoor_players WHERE label=?').get(hostId.player.label);
  assert.notEqual(stored.token_hash,hostId.token);
  assert.equal((await client()('/api/rooms',{data:{rated:true}})).status,401);
  assert.equal((await client()('/api/rooms',{data:{rated:true,hints:true},headers:authPlayer(hostId)})).status,400);
  const {data:host}=await client()('/api/rooms',{data:{rated:true,timeControl:'5+3'},headers:authPlayer(hostId)});
  const peek=await client()('/api/rooms/preview',{data:{room:host.room}});
  assert.deepEqual(peek.data,{mode:'human',rated:true,timeControl:'5+3',phase:'waiting',hints:false,joinable:true});
  assert.ok(!JSON.stringify(peek).includes(hostId.player.label));
  assert.equal((await client()('/api/rooms/join',{data:{room:host.room},headers:authPlayer(guestId)})).status,409);
  assert.equal((await client()('/api/rooms/join',{data:{room:host.room,rated:true},headers:authPlayer(hostId)})).status,409);
  assert.equal((await client()('/api/rooms/join',{data:{room:host.room,rated:true,hints:true},headers:authPlayer(guestId)})).status,400);
  const joined=await client()('/api/rooms/join',{data:{room:host.room,rated:true},headers:authPlayer(guestId)});
  assert.equal(joined.status,200);
  assert.equal(joined.data.state.rated,true);
  assert.equal(joined.data.state.hints,false);
  assert.equal(joined.data.state.players.w.label,hostId.player.label);
  assert.equal(joined.data.state.players.b.label,guestId.player.label);
  assert.equal(joined.data.state.players.b.token,undefined);
  assert.equal(joined.data.state.players.b.id,undefined);
  assert.equal((await client()('/api/rooms/preview',{data:{room:host.room}})).data.joinable,false);
});

test('rated terminal applies balanced K32 Elo once, retains wait-free historic delta, and ranks by Elo only',async()=>{
  const {client,db}=clients();
  const a=await newIdentity(client), b=await newIdentity(client);
  const game=await ratedRoom(client,a,b);
  const terminal=await playMoves(client,game.host,game.guest,['f2f3','e7e5','g2g4','d8h4']);
  assert.equal(terminal.result.status,'checkmate');
  assert.equal(terminal.result.winner,'b');
  assert.deepEqual(terminal.rating,{whiteDelta:-16,blackDelta:16,whiteBefore:1200,blackBefore:1200,whiteAfter:1184,blackAfter:1216});
  await Promise.all([client(game.host)('/api/rooms'),client(game.guest)('/api/rooms'),
    client(game.guest)('/api/rooms/moves',{data:{version:4,uci:'d8h4'}})]);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').get().n,1);
  assert.deepEqual(await getPlayer(client,a),{...a.player,rating:1184,games:1,wins:0,draws:0,losses:1});
  assert.deepEqual(await getPlayer(client,b),{...b.player,rating:1216,games:1,wins:1,draws:0,losses:0});
  const ranking=(await client()('/api/ratings')).data.players;
  assert.deepEqual(ranking.map(x=>[x.rank,x.label,x.rating]),[[1,b.player.label,1216],[2,a.player.label,1184]]);
  assert.ok(!JSON.stringify(ranking).includes(a.token));
  const rematch=await ratedRoom(client,a,b);
  const finish=await playMoves(client,rematch.host,rematch.guest,['e2e4','e7e5','d1h5','b8c6','f1c4','g8f6','h5f7']);
  assert.equal(finish.result.status,'checkmate');
  assert.equal(finish.result.winner,'w');
  assert.equal(finish.rating.whiteDelta,17);
  assert.equal(finish.rating.whiteAfter,1201);
  assert.equal((await client(game.host)('/api/rooms')).data.state.rating.whiteAfter,1184);
});

test('authoritative timeout at zero wins once; no Elo for unplayed flag, casual or engine duels',async()=>{
  let now=1_700_000_000_000;
  const {client,db}=clients(undefined,()=>now);
  const a=await newIdentity(client), b=await newIdentity(client);
  const game=await ratedRoom(client,a,b,'1+0');
  const started=await playMoves(client,game.host,game.guest,['e2e4','e7e5']);
  assert.equal(started.clock.running,'w');
  now+=60_000;
  const checks=await Promise.all([client(game.host)('/api/rooms'),client(game.guest)('/api/rooms'),
    client(game.host)('/api/rooms/moves',{data:{version:3,uci:'g1f3'}})]);
  assert.deepEqual(checks.map(x=>x.status).sort(),[200,200,409]);
  for (const answer of checks) {
    assert.equal(answer.data.state.result.status,'timeout');
    assert.equal(answer.data.state.result.winner,'b');
    assert.deepEqual(answer.data.state.moves,['e2e4','e7e5']);
    assert.equal(answer.data.state.clock.whiteMs,0);
    assert.equal(answer.data.state.clock.running,null);
    assert.equal(answer.data.state.rating.whiteDelta,-16);
  }
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').get().n,1);
  const unplayed=await ratedRoom(client,a,b,'1+0');
  now+=65_000;
  assert.equal((await client(unplayed.host)('/api/rooms')).data.state.rating,null);
  const casual=await humanRoom(client);
  assert.equal((await playMoves(client,casual.host,casual.guest,['f2f3','e7e5','g2g4','d8h4'])).rating,null);
  assert.equal((await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'baseline',blackEngine:'baseline',rated:true},headers:authPlayer(a)})).status,400);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').get().n,1);
});

test('rated player reconnect revokes its prior seat only, keeps moves and running clock, and refuses other identities',async()=>{
  let now=1_700_000_000_000;
  const {client}=clients(undefined,()=>now);
  const a=await newIdentity(client), b=await newIdentity(client), observer=await newIdentity(client);
  const {host,guest}=await ratedRoom(client,a,b,'3+2');
  now+=1000;
  const before=await playMoves(client,host,guest,['e2e4']);
  const alien=await client()('/api/rooms/reconnect',{data:{room:host.room},headers:authPlayer(observer)});
  assert.equal(alien.status,403);
  now+=2000;
  const recovered=await client()('/api/rooms/reconnect',{data:{room:host.room},headers:authPlayer(b)});
  assert.equal(recovered.status,200);assert.equal(recovered.data.role,'b');
  assert.notEqual(recovered.data.token,guest.token);
  assert.deepEqual(recovered.data.state.moves,before.moves);
  assert.equal(recovered.data.state.version,before.version);
  assert.equal(recovered.data.state.clock.blackMs,178000);
  assert.equal(recovered.data.state.clock.running,'b');
  assert.equal((await client(guest)('/api/rooms')).status,401);
  assert.equal((await client(guest)('/api/rooms/moves',{data:{uci:'e7e5',version:2}})).status,401);
  const reply=await client(recovered.data)('/api/rooms/moves',{data:{uci:'e7e5',version:2}});
  assert.equal(reply.status,200);
  assert.equal(reply.data.state.clock.blackMs,180000);
  assert.equal((await client(host)('/api/rooms')).data.state.moves.length,2);
});


test('resignation is seated, versioned, terminal exactly once, and a clock flag wins the race',async()=>{
  let now=1_700_000_000_000;
  const {client,db}=clients(undefined,()=>now);
  const a=await newIdentity(client), b=await newIdentity(client);
  const game=await ratedRoom(client,a,b,'3+2');
  const played=await playMoves(client,game.host,game.guest,['e2e4','e7e5']);
  assert.equal(played.version,3);
  assert.equal((await client(game.host)('/api/rooms/resign',{data:{version:2}})).status,409);
  const resigns=await Promise.all([
    client(game.host)('/api/rooms/resign',{data:{version:3}}),
    client(game.guest)('/api/rooms/resign',{data:{version:3}})
  ]);
  assert.deepEqual(resigns.map(x=>x.status).sort(),[200,409]);
  const winner=resigns.find(x=>x.status===200).data.state.result.winner;
  assert.ok(['w','b'].includes(winner));
  for(const x of resigns) assert.equal(x.data.state.result.status,'resignation');
  const snapshot=await client(game.host)('/api/rooms');
  assert.equal(snapshot.data.state.clock.running,null);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM trapdoor_elo_games').get().n,1);
  const open=await client()('/api/rooms',{data:{}});
  assert.equal((await client(open.data)('/api/rooms/resign',{data:{version:0}})).status,409);
  const watch=await client()('/api/rooms',{data:{mode:'watch',whiteEngine:'tuned',blackEngine:'tuned'}});
  assert.equal((await client(watch.data)('/api/rooms/resign',{data:{version:0}})).status,403);
  const expiry=await ratedRoom(client,a,b,'1+0');
  now+=61_000;
  const afterFlag=await client(expiry.guest)('/api/rooms/resign',{data:{version:1}});
  assert.equal(afterFlag.status,409);
  assert.equal(afterFlag.data.state.result.status,'timeout');
  assert.equal(afterFlag.data.state.result.winner,'b');
  assert.equal(afterFlag.data.state.rating,null);
});


test('committed D1 thresholds exactly implement K32 Elo at all integer rating differences',()=>{
  const generator=eloResultSql('input.winner');
  assert.ok(ratedFixture.includes(eloResultSql("json_extract(NEW.outcome,'$.winner')")));
  const db=new DatabaseSync(':memory:');
  for(const result of ['w','b','draw']){
    const q=db.prepare('SELECT '+generator+' AS delta FROM (SELECT ? AS winner) input, (SELECT 1200 rating) w, (SELECT ? AS rating) b');
    for(let d=-1300;d<=1300;d++){
      assert.equal(q.get(result==='draw'?null:result,1200+d).delta,eloDelta(d,result));
    }
    for(const d of [-100_000,100_000]){
      assert.equal(q.get(result==='draw'?null:result,1200+d).delta,eloDelta(d,result));
    }
  }
});

test('equal Elo shares rank; rated draws change only the correct totals',async()=>{
  const {client}=clients();
  const a=await newIdentity(client),b=await newIdentity(client);
  const game=await ratedRoom(client,a,b);
  const finished=await playMoves(client,game.host,game.guest,['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']);
  assert.equal(finished.result.status,'threefold-repetition');
  assert.equal(finished.rating.whiteDelta,0);
  const list=(await client()('/api/ratings')).data.players;
  assert.deepEqual(list.map(x=>[x.rank,x.rating,x.games,x.draws]),[[1,1200,1,1],[1,1200,1,1]]);
});
