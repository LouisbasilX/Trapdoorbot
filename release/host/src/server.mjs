import { roomApi } from './room.mjs';
import { branchApi } from './branch-refs.mjs';

/** Apply these headers on HTML, assets and endpoints; invitation fragments never enter HTTP. */
export function siteHeaders(headers = new Headers()) {
  const h = new Headers(headers);
  h.set('referrer-policy','no-referrer');
  h.set('x-content-type-options','nosniff');
  return h;
}

/** Apply before your existing static app fetch; this function returns null for non-API paths. */
export async function route(request,env,dependencies) {
  return (await roomApi(request,env,dependencies)) ?? (await branchApi(request,dependencies));
}
export default {
  async fetch(request, env) {
    const api = await route(request,env);
    if (api) return api;
    if (env?.ASSETS?.fetch) {
      const file=await env.ASSETS.fetch(request);
      return new Response(file.body,{status:file.status,statusText:file.statusText,headers:siteHeaders(file.headers)});
    }
    return new Response('Trapdoor Playtest assets not configured.',{status:404,headers:siteHeaders()});
  },
};

