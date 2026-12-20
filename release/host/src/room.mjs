import { TrapdoorGame, START_FEN } from './trapdoor-referee.ts';

const MAX_BODY = 1024;
const MAX_PLY = 400;
const ROOM_TTL = 6 * 60 * 60 * 1000;
const ROOM_LIMIT = 500;
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const gitCommitPattern = /^[0-9a-f]{40}$/;
const engineIds = new Set(['baseline','tuned','adaptive']);
const stableEngineId = /^[a-z][a-z0-9-]{1,30}$/;
const codePattern = /^[2-9A-HJ-NP-Z]{16}$/;
const tokenPattern = /^[0-9a-f]{64}$/;
const uciPattern = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const noStore = {'cache-control':'no-store', 'referrer-policy':'no-referrer', 'x-content-type-options':'nosniff'};
const startKey = 'P|' + START_FEN.split(' ').slice(0,4).join(' ');
const ROOM_SELECT = 'SELECT r.*, w.label AS w_label,w.rating AS w_rating,w.games AS w_games,w.wins AS w_wins,w.draws AS w_draws,w.losses AS w_losses,'+
  ' b.label AS b_label,b.rating AS b_rating,b.games AS b_games,b.wins AS b_wins,b.draws AS b_draws,b.losses AS b_losses,'+
  ' e.white_before AS elo_white_before,e.black_before AS elo_black_before,e.white_delta AS elo_white_delta'+
  ' FROM trapdoor_rooms r LEFT JOIN trapdoor_players w ON w.id=r.white_player_id'+
  ' LEFT JOIN trapdoor_players b ON b.id=r.black_player_id LEFT JOIN trapdoor_elo_games e ON e.room_code=r.code WHERE r.code=?';

export const reply = (data, status = 200, extra = {}) => Response.json(data, {status, headers:{...noStore, ...extra}});
function error(error, status, state) { return reply(state ? {error,state} : {error},status); }
function plain(object) { return !!object && typeof object === 'object' && !Array.isArray(object); }
function allowed(object, keys) { return plain(object) && Object.keys(object).every(k=>keys.includes(k)); }
function hex(bytes) { return Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join(''); }
function randomCode() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>alphabet[b & 31]).join(''); }
function randomToken() { return hex(crypto.getRandomValues(new Uint8Array(32))); }
async function hash(token) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))); }
function code(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const folded = value.trim().replace(/[- ]/g,'').toUpperCase();
  return codePattern.test(folded) ? folded : null;
}
function authToken(request) {
  const value = request.headers.get('authorization') ?? '';
  if (!value.startsWith('Bearer ')) return null;
  const token = value.slice(7);
  return tokenPattern.test(token) ? token : null;
}
function matches(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string' || expected.length !== actual.length) return false;
  let diff=0; for (let n=0;n<expected.length;n++) diff |= expected.charCodeAt(n)^actual.charCodeAt(n);
  return diff===0;
}
function roleFor(row, tokenHash) {
  if (matches(row.host_hash,tokenHash)) return 'w';
  if (matches(row.guest_hash,tokenHash)) return row.mode==='watch' ? 'spectator' : 'b';
  return null;
}
function state(row,now=Date.now()) {
  return {
    mode:row.mode, whiteEngine:row.white_engine, blackEngine:row.black_engine,
    whiteEngineCommit:row.white_engine_commit, blackEngineCommit:row.black_engine_commit,
    rated:!!row.rated,timeControl:row.time_control,clock:liveClock(row,now),
    players:{w:stats(row,'w_'),b:stats(row,'b_')},
    rating:row.elo_white_delta==null?null:{
      whiteDelta:row.elo_white_delta,blackDelta:-row.elo_white_delta,
      whiteBefore:row.elo_white_before,blackBefore:row.elo_black_before,
      whiteAfter:row.elo_white_before+row.elo_white_delta,blackAfter:row.elo_black_before-row.elo_white_delta,
    },
    hints:row.mode==='human' && !row.rated && !!row.hints_host && !!row.hints_guest,
    phase:row.mode==='watch' || row.guest_hash ? 'active':'waiting',
    moves:JSON.parse(row.move_log), version:row.version, expiresAt:row.expires_at,
    result:row.outcome ? JSON.parse(row.outcome) : null
  };
}
function sameOrigin(request) {
  const origin=request.headers.get('origin');
  return (!origin || origin === new URL(request.url).origin) && request.headers.get('sec-fetch-site')!=='cross-site';
}
async function body(request) {
  const ct=request.headers.get('content-type')?.split(';')[0]?.trim()?.toLowerCase();
  if (ct!=='application/json') return [null,error('Send application/json.',415)];
  const declared=request.headers.get('content-length');
  if (declared!==null && (!/^\d+$/.test(declared) || Number(declared)>MAX_BODY)) return [null,error('Request too large.',413)];
  const reader=request.body?.getReader();
  if (!reader) return [null,error('Send a JSON object.',400)];
  let count=0,text='',decoder=new TextDecoder('utf-8',{fatal:true});
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) { text+=decoder.decode(); break; }
      count+=value.byteLength;
      if (count>MAX_BODY) { await reader.cancel(); return [null,error('Request too large.',413)]; }
      text+=decoder.decode(value,{stream:true});
    }
    const parsed=JSON.parse(text);
    return plain(parsed) ? [parsed,null] : [null,error('Send a JSON object.',400)];
  } catch { return [null,error('Invalid JSON.',400)]; }
  finally { reader.releaseLock(); }
}
function changes(result) { return result.meta?.changes ?? 0; }

const timeControls = Object.freeze({
  untimed:[null,0], '1+0':[60_000,0], '3+2':[180_000,2_000], '5+0':[300_000,0],
  '5+3':[300_000,3_000], '10+0':[600_000,0], '15+10':[900_000,10_000], '30+0':[1_800_000,0],
});
const PLAYER_LIMIT=10_000;
function acceptsPreset(preset) { return typeof preset==='string' && Object.hasOwn(timeControls,preset); }
function roomTurn(row) { return row.fen.split(' ')[1]; }
function stats(row,prefix='') {
  const read=name=>row[prefix+name];
  return typeof read('label')==='string' ? {
    label:read('label'),rating:read('rating'),games:read('games'),
    wins:read('wins'),draws:read('draws'),losses:read('losses')
  } : null;
}
function liveClock(row,now) {
  if (row.time_control==='untimed') return null;
  const running=row.outcome || row.clock_at===null ? null : roomTurn(row);
  const elapsed=running ? Math.max(0,now-row.clock_at) : 0;
  return {
    whiteMs:Math.max(0,row.white_ms-(running==='w'?elapsed:0)),
    blackMs:Math.max(0,row.black_ms-(running==='b'?elapsed:0)),
    running,serverNow:now,incrementMs:timeControls[row.time_control][1]
  };
}
async function playerByToken(request, db, header='x-player-token') {
  const token=header==='authorization' ? authToken(request) : request.headers.get(header);
  if (!token || !tokenPattern.test(token)) return null;
  return await db.prepare('SELECT id,label,rating,games,wins,draws,losses FROM trapdoor_players WHERE token_hash=?').bind(await hash(token)).first();
}
async function createPlayer(request,db,now) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,[])) return error('Player IDs are anonymous; no profile data is needed.',400);
  const token=randomToken(), th=await hash(token);
  for (let i=0;i<3;i++) {
    const id=hex(crypto.getRandomValues(new Uint8Array(16))), label='Player-'+randomCode().slice(0,8);
    const result=await db.prepare(
      'INSERT OR IGNORE INTO trapdoor_players (id,label,token_hash,created_at) '+
      'SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM trapdoor_players)<?'
    ).bind(id,label,th,now,PLAYER_LIMIT).run();
    if (changes(result)===1) {
      const found=await db.prepare('SELECT label,rating,games,wins,draws,losses FROM trapdoor_players WHERE id=?').bind(id).first();
      return reply({player:stats(found),token},201);
    }
  }
  return error('New rating identities are unavailable on this playtest.',503);
}
async function rankings(db) {
  const result=await db.prepare(
    'SELECT label,rating,games,wins,draws,losses FROM trapdoor_players WHERE games>0 ORDER BY rating DESC,label ASC LIMIT 50'
  ).all();
  let rank=0;
  return reply({players:result.results.map((row,i,rows)=> {
    if (i===0 || row.rating!==rows[i-1].rating) rank=i+1;
    return {rank,...stats(row)};
  })});
}
async function previewRoom(request,db,now) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['room'])) return error('Invalid invitation.',400);
  const room=code(data.room);
  if (!room) return error('Invalid room code.',400);
  const row=await db.prepare(ROOM_SELECT).bind(room).first();
  if (!row || row.expires_at<=now) return error('Room not found or expired.',404);
  return reply({mode:row.mode,rated:!!row.rated,timeControl:row.time_control,
    phase:row.mode==='watch'||row.guest_hash?'active':'waiting',
    hints:row.mode==='human'&&!row.rated&&!!row.hints_host,
    joinable:!row.guest_hash&&!row.outcome});
}
async function settleTimeout(row,db,now) {
  const clock=liveClock(row,now);
  if (!clock?.running || row.expires_at<=now) return row;
  const remaining=clock.running==='w' ? clock.whiteMs : clock.blackMs;
  if (remaining>0) return row;
  const loser=clock.running, winner=loser==='w'?'b':'w';
  const outcome={status:'timeout',winner,reason:(loser==='w'?'White':'Black')+' ran out of time. '+(winner==='w'?'White':'Black')+' wins.'};
  await db.prepare(
    'UPDATE trapdoor_rooms SET white_ms=?,black_ms=?,clock_at=NULL,outcome=?,version=version+1 '+
    'WHERE code=? AND version=? AND expires_at>? AND outcome IS NULL'
  ).bind(clock.whiteMs,clock.blackMs,JSON.stringify(outcome),row.code,row.version,now).run();
  return await db.prepare(ROOM_SELECT).bind(row.code).first() ?? row;
}
async function recover(request,db,clock) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['room'])) return error('Invalid invitation.',400);
  const room=code(data.room);
  if (!room) return error('Invalid room code.',400);
  let row=await db.prepare(ROOM_SELECT).bind(room).first();
  const now=clock();
  if (!row || row.expires_at<=now) return error('Room not found or expired.',404);
  if (!row.rated || row.mode!=='human') return error('Use this room’s original seat token.',403);
  const player=await playerByToken(request,db);
  if (!player) return error('Your rating identity is required.',401);
  const role=player.id===row.white_player_id?'w':player.id===row.black_player_id?'b':null;
  if (!role) return error('This identity is not a player in the room.',403);
  const token=randomToken(), th=await hash(token);
  const field=role==='w'?'host_hash':'guest_hash';
  const result=await db.prepare(
    'UPDATE trapdoor_rooms SET '+field+'=? WHERE code=? AND '+field+'=? AND expires_at>?'
  ).bind(th,room,row[field],now).run();
  if (changes(result)!==1) return error('The seat changed. Try reconnecting again.',409);
  row=await db.prepare(ROOM_SELECT).bind(room).first();
  row=await settleTimeout(row,db,clock());
  return reply({room,role,token,state:state(row,clock())});
}


async function create(request,db,clock) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['mode','whiteEngine','blackEngine','whiteEngineCommit','blackEngineCommit','hints','timeControl','rated'])) return error('Unsupported room options.',400);
  const mode=data.mode ?? 'human';
  if (mode!=='human' && mode!=='watch') return error('Invalid room mode.',400);
  if (data.hints!==undefined && typeof data.hints!=='boolean') return error('Invalid hints option.',400);
  if (data.rated!==undefined && typeof data.rated!=='boolean') return error('Invalid rated option.',400);
  const preset=data.timeControl??'untimed', rated=data.rated===true;
  if (!acceptsPreset(preset)) return error('Unknown clock preset.',400);
  if (mode!=='human' && (rated || preset!=='untimed')) return error('Ratings and clocks are for human games.',400);
  if (rated && data.hints===true) return error('Rated games do not allow hints.',400);
  const ratedPlayer=rated ? await playerByToken(request,db) : null;
  if (rated && !ratedPlayer) return error('Create or reconnect your rating identity.',401);
  const base=timeControls[preset][0], now=clock();
  const white=mode==='watch' ? data.whiteEngine : null;
  const black=mode==='watch' ? data.blackEngine : null;
  const wc=data.whiteEngineCommit ?? null, bc=data.blackEngineCommit ?? null;
  if ((wc!==null && (typeof wc!=='string' || !gitCommitPattern.test(wc) || white==='adaptive')) ||
      (bc!==null && (typeof bc!=='string' || !gitCommitPattern.test(bc) || black==='adaptive'))) return error('Invalid engine commit.',400);
  const engineOk = (id,commit)=>typeof id==='string' && stableEngineId.test(id) && (engineIds.has(id)||commit!==null);
  if (mode==='watch' && (!engineOk(white,wc) || !engineOk(black,bc))) return error('Choose two available engine IDs.',400);
  if (mode==='human' && (data.whiteEngine!==undefined || data.blackEngine!==undefined || wc || bc)) return error('Human rooms use human seats.',400);

  // Indexed, bounded cleanup; stale rooms cannot be used even before cleanup.
  await db.prepare('DELETE FROM trapdoor_rooms WHERE code IN (SELECT code FROM trapdoor_rooms WHERE expires_at <= ? LIMIT 32)').bind(now).run();
  const token=randomToken();
  const th=await hash(token);
  for (let attempt=0;attempt<3;attempt++) {
    const room=randomCode();
    const expiration=now+ROOM_TTL;
    const result=await db.prepare(
      'INSERT OR IGNORE INTO trapdoor_rooms (code,host_hash,mode,white_engine,black_engine,white_engine_commit,black_engine_commit,hints_host,fen,position_counts,expires_at,created_at,rated,time_control,white_ms,black_ms,white_player_id) '+
      'SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM trapdoor_rooms WHERE expires_at > ?) < ?'
    ).bind(room,th,mode,white,black,wc,bc,mode==='human'&&data.hints===true?1:0,START_FEN,JSON.stringify({[startKey]:1}),expiration,now,rated?1:0,preset,base,base,ratedPlayer?.id??null,now,ROOM_LIMIT).run();
    if (changes(result)===1) {
      const row=await db.prepare(ROOM_SELECT).bind(room).first();
      return reply({room,role:'w',token,state:state(row,clock())},201);
    }
  }
  return error('No room slots are available. Try later.',503);
}
async function join(request,db,clock) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['room','hints','rated']) || (data.hints!==undefined && typeof data.hints!=='boolean') ||
      (data.rated!==undefined && typeof data.rated!=='boolean')) return error('Invalid invitation.',400);
  const room=code(data.room);
  if (!room) return error('Invalid room code.',400);
  const row=await db.prepare(ROOM_SELECT).bind(room).first();
  if (!row || row.expires_at<=clock()) return error('Room not found or expired.',404);
  if (row.guest_hash || row.outcome) return error('This room already has a guest or has ended.',409);
  if (!!row.rated !== (data.rated===true)) return error(row.rated?'Explicitly accept the rated game before joining.':'This room is unrated.',409);
  if (row.rated && data.hints===true) return error('Rated games do not allow hints.',400);
  const ratedPlayer=row.rated ? await playerByToken(request,db) : null;
  if (row.rated && !ratedPlayer) return error('Create or reconnect your rating identity.',401);
  if (ratedPlayer?.id===row.white_player_id) return error('You cannot play your own rated identity.',409);
  const token=randomToken();
  const th=await hash(token);
  // A competing join can only claim this slot once. Watches don't consent to hints.
  const now=clock();
  const result=await db.prepare(
    'UPDATE trapdoor_rooms SET guest_hash=?,hints_guest=?,black_player_id=?,clock_at=?,version=version+1 '+
    'WHERE code=? AND guest_hash IS NULL AND expires_at>? AND outcome IS NULL'
  ).bind(th,row.mode==='human'&&!row.rated&&data.hints===true?1:0,ratedPlayer?.id??null,
    row.time_control==='untimed'?null:now,room,now).run();
  if (changes(result)!==1) return error('Guest seat unavailable.',409);
  const current=await db.prepare(ROOM_SELECT).bind(room).first();
  return reply({room,role:row.mode==='watch'?'spectator':'b',token,state:state(current,clock())});
}
async function authorized(request,db,now) {
  const room=code(request.headers.get('x-room-code'));
  const token=authToken(request);
  if (!room || !token) return [null,null,error('Room authorization required.',401)];
  const row=await db.prepare(ROOM_SELECT).bind(room).first();
  if (!row) return [null,null,error('Room not found or expired.',404)];
  const role=roleFor(row,await hash(token));
  if (!role) return [null,null,error('Invalid room authorization.',401)];
  if (row.expires_at<=now) return [null,null,error('Room expired.',410)];
  return [row,role,null];
}
async function move(request,db,clock) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  // Use server arrival after the bounded JSON body was read, not a client-supplied time.
  const arrived=clock();
  const [loaded,role,failure]=await authorized(request,db,arrived);
  if (failure) return failure;
  const row=await settleTimeout(loaded,db,arrived);
  const old=state(row,arrived);
  if (role==='spectator') return error('Spectators are read-only.',403);
  if (old.phase!=='active') return error('Wait for the other player.',409,old);
  if (old.result) return error('This game is already over.',409,old);
  if (!allowed(data,['uci','version']) || typeof data.uci!=='string' || !uciPattern.test(data.uci) ||
    !Number.isSafeInteger(data.version) || data.version<0) return error('Invalid move submission.',400);
  if (data.version!==row.version) return error('Room state changed. Refresh before moving.',409,old);

  // A server-owned Fen + previous keys permit exact repetition adjudication without
  // replaying up to 400 plies on every Worker request.
  const positionCounts=JSON.parse(row.position_counts);
  const game=TrapdoorGame.resumeRoom(row.fen,positionCounts);
  if (row.mode==='human' && game.turn()!==role) return error('It is not your turn.',403);
  const played=game.move(data.uci);
  if (!played || played.uci!==data.uci) return error('Illegal Trapdoor Chess move.',422);
  const moves=[...old.moves,played.uci];
  const counts=game.roomPositionCounts();
  const outcome=game.result ?? (moves.length>=MAX_PLY ? {status:'move-limit',winner:null,reason:'Playtest room reached the 400-ply limit.'}:null);
  const active=liveClock(row,arrived);
  const white=active ? active.whiteMs+(played.color==='w'?active.incrementMs:0) : null;
  const black=active ? active.blackMs+(played.color==='b'?active.incrementMs:0) : null;
  const field=role==='w'?'host_hash':'guest_hash';
  const update=await db.prepare(
    'UPDATE trapdoor_rooms SET fen=?,position_counts=?,move_log=?,outcome=?,white_ms=?,black_ms=?,clock_at=?,version=version+1 '+
    'WHERE code=? AND version=? AND expires_at>? AND '+field+'=? AND outcome IS NULL'
  ).bind(game.fen(),JSON.stringify(counts),JSON.stringify(moves),outcome?JSON.stringify(outcome):null,
    white,black,active&&!outcome?Math.max(arrived,row.clock_at):null,row.code,row.version,arrived,loaded[field]).run();
  const current=await db.prepare(ROOM_SELECT).bind(row.code).first();
  if (!current || current.expires_at<=arrived) return error('Room expired.',410);
  // D1 counts rows written by Elo triggers in addition to the single CAS room row.
  if (changes(update)<1) {
    if (current[field]!==loaded[field]) return error('Your seat was reconnected elsewhere.',401);
    return error('Room state changed. Refresh before moving.',409,state(current,clock()));
  }
  return reply({state:state(current,clock())});
}
async function resign(request,db,clock) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['version']) || !Number.isSafeInteger(data.version) || data.version<0) return error('Invalid resignation.',400);
  const now=clock();
  const [loaded,role,failure]=await authorized(request,db,now);
  if (failure) return failure;
  if (loaded.mode!=='human' || role==='spectator') return error('Only a seated human player can resign.',403);
  const row=await settleTimeout(loaded,db,now);
  const old=state(row,now);
  if (old.phase!=='active') return error('Wait for the other player.',409,old);
  if (old.result) return error('This game is already over.',409,old);
  if (data.version!==row.version) return error('Room state changed. Refresh before resigning.',409,old);

  const outcome={status:'resignation',winner:role==='w'?'b':'w',reason:role==='w'?'White resigned. Black wins.':'Black resigned. White wins.'};
  const active=liveClock(row,now), field=role==='w'?'host_hash':'guest_hash';
  const change=await db.prepare(
    'UPDATE trapdoor_rooms SET outcome=?,white_ms=?,black_ms=?,clock_at=NULL,version=version+1 '+
    'WHERE code=? AND version=? AND expires_at>? AND '+field+'=? AND outcome IS NULL'
  ).bind(JSON.stringify(outcome),active?.whiteMs??null,active?.blackMs??null,row.code,row.version,now,loaded[field]).run();
  const current=await db.prepare(ROOM_SELECT).bind(row.code).first();
  if (!current || current.expires_at<=now) return error('Room expired.',410);
  // A rated terminal may also write a ledger row and two player rows.
  if (changes(change)<1) {
    if (current[field]!==loaded[field]) return error('Your seat was reconnected elsewhere.',401);
    return error('Room state changed. Refresh before resigning.',409,state(current,clock()));
  }
  return reply({state:state(current,clock())});
}


export async function roomApi(request,env,{clock=Date.now}={}) {
  const path=new URL(request.url).pathname;
  if (!['/api/rooms','/api/rooms/join','/api/rooms/moves','/api/rooms/preview','/api/rooms/reconnect','/api/rooms/resign','/api/players','/api/ratings'].includes(path)) return null;
  if (!env?.DB) return error('The room service has not been configured.',503);
  const allowedMethods=path==='/api/rooms'||path==='/api/players' ? ['GET','POST'] : path==='/api/ratings' ? ['GET'] : ['POST'];
  if (!allowedMethods.includes(request.method)) return reply({error:'Method not allowed.'},405,{allow:allowedMethods.join(', ')});
  if (!sameOrigin(request)) return error('Use the game site to access rooms.',403);
  const time=clock();
  try {
    if (path==='/api/ratings') return await rankings(env.DB);
    if (path==='/api/players') {
      if (request.method==='POST') return await createPlayer(request,env.DB,time);
      const player=await playerByToken(request,env.DB,'authorization');
      return player?reply({player:stats(player)}):error('Rating identity authorization required.',401);
    }
    if (path==='/api/rooms/preview') return await previewRoom(request,env.DB,time);
    if (path==='/api/rooms/reconnect') return await recover(request,env.DB,clock);
    if (path==='/api/rooms/join') return await join(request,env.DB,clock);
    if (path==='/api/rooms/resign') return await resign(request,env.DB,clock);
    if (path==='/api/rooms/moves') return await move(request,env.DB,clock);
    if (request.method==='POST') return await create(request,env.DB,clock);
    const [row,,failure]=await authorized(request,env.DB,time);
    return failure ?? reply({state:state(await settleTimeout(row,env.DB,time),clock())});
  } catch {
    // Never log identifiers, headers, tokens, bodies or SQL bindings.
    return error('The room service could not finish this request.',503);
  }
}

