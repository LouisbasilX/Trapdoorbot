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
const ROOM_SELECT = 'SELECT * FROM trapdoor_rooms WHERE code = ?';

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
function state(row) {
  return {
    mode:row.mode, whiteEngine:row.white_engine, blackEngine:row.black_engine,
    whiteEngineCommit:row.white_engine_commit, blackEngineCommit:row.black_engine_commit,
    hints:row.mode==='human' && !!row.hints_host && !!row.hints_guest,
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
async function create(request,db,now) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['mode','whiteEngine','blackEngine','whiteEngineCommit','blackEngineCommit','hints'])) return error('Unsupported room options.',400);
  const mode=data.mode ?? 'human';
  if (mode!=='human' && mode!=='watch') return error('Invalid room mode.',400);
  if (data.hints!==undefined && typeof data.hints!=='boolean') return error('Invalid hints option.',400);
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
      'INSERT OR IGNORE INTO trapdoor_rooms (code,host_hash,mode,white_engine,black_engine,white_engine_commit,black_engine_commit,hints_host,fen,position_counts,expires_at,created_at) '+
      'SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM trapdoor_rooms WHERE expires_at > ?) < ?'
    ).bind(room,th,mode,white,black,wc,bc,mode==='human'&&data.hints===true?1:0,START_FEN,JSON.stringify({[startKey]:1}),expiration,now,now,ROOM_LIMIT).run();
    if (changes(result)===1) {
      const row=await db.prepare(ROOM_SELECT).bind(room).first();
      return reply({room,role:'w',token,state:state(row)},201);
    }
  }
  return error('No room slots are available. Try later.',503);
}
async function join(request,db,now) {
  const [data,bad]=await body(request);
  if (bad) return bad;
  if (!allowed(data,['room','hints']) || (data.hints!==undefined && typeof data.hints!=='boolean')) return error('Invalid invitation.',400);
  const room=code(data.room);
  if (!room) return error('Invalid room code.',400);
  const row=await db.prepare(ROOM_SELECT).bind(room).first();
  if (!row || row.expires_at<=now) return error('Room not found or expired.',404);
  if (row.guest_hash) return error('This room already has a guest.',409);
  const token=randomToken();
  const th=await hash(token);
  // A competing join can only claim this slot once. Watches don't consent to hints.
  const result=await db.prepare('UPDATE trapdoor_rooms SET guest_hash=?, hints_guest=?, version=version+1 WHERE code=? AND guest_hash IS NULL AND expires_at>?')
    .bind(th,row.mode==='human'&&data.hints===true?1:0,room,now).run();
  if (changes(result)!==1) return error('Guest seat unavailable.',409);
  const current=await db.prepare(ROOM_SELECT).bind(room).first();
  return reply({room,role:row.mode==='watch'?'spectator':'b',token,state:state(current)});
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
async function move(request,db,now) {
  const [row,role,failure]=await authorized(request,db,now);
  if (failure) return failure;
  const old=state(row);
  if (role==='spectator') return error('Spectators are read-only.',403);
  if (old.phase!=='active') return error('Wait for the other player.',409,old);
  if (old.result) return error('This game is already over.',409,old);
  const [data,bad]=await body(request);
  if (bad) return bad;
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
  const update=await db.prepare(
    'UPDATE trapdoor_rooms SET fen=?,position_counts=?,move_log=?,outcome=?,version=version+1 WHERE code=? AND version=? AND expires_at>? AND outcome IS NULL'
  ).bind(game.fen(),JSON.stringify(counts),JSON.stringify(moves),outcome?JSON.stringify(outcome):null,row.code,row.version,now).run();
  const current=await db.prepare(ROOM_SELECT).bind(row.code).first();
  if (!current || current.expires_at<=now) return error('Room expired.',410);
  if (changes(update)!==1) return error('Room state changed. Refresh before moving.',409,state(current));
  return reply({state:state(current)});
}
export async function roomApi(request,env,{clock=Date.now}={}) {
  const path=new URL(request.url).pathname;
  if (!['/api/rooms','/api/rooms/join','/api/rooms/moves'].includes(path)) return null;
  if (!env?.DB) return error('The room service has not been configured.',503);
  const allowedMethods=path==='/api/rooms' ? ['GET','POST'] : ['POST'];
  if (!allowedMethods.includes(request.method)) return reply({error:'Method not allowed.'},405,{allow:allowedMethods.join(', ')});
  if (!sameOrigin(request)) return error('Use the game site to access rooms.',403);
  const time=clock();
  try {
    if (path==='/api/rooms/join') return await join(request,env.DB,time);
    if (path==='/api/rooms/moves') return await move(request,env.DB,time);
    if (request.method==='POST') return await create(request,env.DB,time);
    const [row,,failure]=await authorized(request,env.DB,time);
    return failure ?? reply({state:state(row)});
  } catch {
    // Never log identifiers, headers, tokens, bodies or SQL bindings.
    return error('The room service could not finish this request.',503);
  }
}

