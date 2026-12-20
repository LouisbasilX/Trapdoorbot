import { reply } from './room.mjs';
const REPO = 'LouisbasilX/Trapdoorbot';
const UPSTREAM = 'https://api.github.com/repos/'+REPO+'/branches?per_page=100';
const ttl = 60_000, errorTtl = 15_000;
let cached;
let inflight;
export function clearBranchCache() { cached=undefined; inflight=undefined; }
function completeResult(when,refs) {return {repository:REPO, status:'confirmed', refs, checkedAt:when}; }
function unavailable(when) {return {repository:REPO, status:'unavailable', refs:[], checkedAt:when}; }
async function load(when,fetcher) {
  const refs = new Map();
  const timeout = AbortSignal.timeout(4000);
  try {
    for (let page=1;page<=4;page++) {
      const response=await fetcher(UPSTREAM+'&page='+page,{
        signal:timeout,redirect:'error',
        headers:{accept:'application/vnd.github+json','user-agent':'Trapdoorbot-Playtest'}
      });
      if (!response.ok) return unavailable(when);
      const payload=await response.json();
      if (!Array.isArray(payload) || payload.length>100) return unavailable(when);
      for (const entry of payload) {
        const name=entry?.name, sha=entry?.commit?.sha;
        if (typeof name!=='string' || !name.length || name.length>240 ||
            /[\u0000-\u0020\u007f\\~^:?*[\]]/.test(name) ||
            !/^[0-9a-f]{40}$/.test(sha) || refs.has(name)) return unavailable(when);
        refs.set(name,sha);
      }
      // Use the existence of a next relation only, not its untrusted URL.
      const more=(response.headers.get('link')??'').split(',').some(s=>/;\s*rel="next"\s*$/.test(s.trim()));
      if (!more) {
        if (payload.length===100 || !refs.size) return unavailable(when); // fail closed on ambiguity
        return completeResult(when,[...refs].map(([name,sha])=>({name,sha})));
      }
      if (!payload.length) return unavailable(when);
    }
  } catch { /* network/timeout/invalid response are never evidence of deletion */ }
  return unavailable(when);
}
export async function branchApi(request,{clock=Date.now,fetcher=globalThis.fetch}={}) {
  if (new URL(request.url).pathname!=='/api/engine-refs') return null;
  if (request.method!=='GET') return reply({error:'Method not allowed.'},405,{allow:'GET'});
  const now=clock();
  if (!cached || now>cached.expiration) {
    inflight ??= load(now,fetcher).then(value=>{
      cached={value,expiration:clock()+(value.status==='confirmed'?ttl:errorTtl)};
      return value;
    }).finally(()=>{inflight=undefined;});
    await inflight;
  }
  return reply(cached.value,200);
}

