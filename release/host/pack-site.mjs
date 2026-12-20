import { readdir, readFile, stat, writeFile, mkdir, realpath } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { createHash } from 'node:crypto';

const [assetDir, outDir] = process.argv.slice(2);
if (!assetDir || !outDir) throw new Error('Usage: node pack-site.mjs ASSET_DIR SITE_OUTPUT_DIR');
const base = await realpath(assetDir);
const output = resolve(outDir,'server');
const types = {
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.wasm':'application/wasm','.json':'application/json; charset=utf-8',
  '.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.ico':'image/x-icon',
  '.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.nnue':'application/octet-stream',
  '.bin':'application/octet-stream','.gz':'application/gzip',
};
const assets = Object.create(null);
let raw = 0;
async function walk(dir,rel=''){
  const entries=(await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
  for(const entry of entries){
    if(entry.name.startsWith('.')||!/^[A-Za-z0-9_ .-]+$/.test(entry.name)) continue;
    const path=join(dir,entry.name), name=rel+entry.name;
    if(entry.isDirectory()) await walk(path,name+'/');
    else if(entry.isFile() && types[extname(entry.name).toLowerCase()]){
      const bytes=await readFile(path);
      raw+=bytes.length;
      if(raw>32*1024*1024) throw new Error('Embedded static files exceed the compact playtest deployment limit');
      const ext=extname(entry.name).toLowerCase();
      assets['/'+name]=[
        types[ext],createHash('sha256').update(bytes).digest('hex'),bytes.toString('base64'),bytes.length
      ];
    }
  }
}
await walk(base);
if(!assets['/index.html']) throw new Error('Expected index.html in the asset directory');
const api = await readFile(new URL('./dist/server/index.js',import.meta.url),'utf8');
const STATIC_WORKER = String.raw`
const src = new URL(request.url);
const key=(src.pathname==='/' ? '/index.html' : decodeURIComponent(src.pathname));
if (request.method !== 'GET' && request.method !== 'HEAD') {
  return new Response('Method not allowed',{status:405,headers:{allow:'GET, HEAD','referrer-policy':'no-referrer'}});
}
const item=Object.hasOwn(tdAssets,key) ? tdAssets[key] : null;
if(!item) return new Response('Page not found',{status:404,headers:{'referrer-policy':'no-referrer'}});
const etag='"'+item[1]+'"';
const headers={
 'content-type':item[0],'cache-control':key==='/index.html'?'no-cache':'public, max-age=300','etag':etag,
 'cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp',
 'cross-origin-resource-policy':'same-origin','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
};
if(request.headers.get('if-none-match')===etag) return new Response(null,{status:304,headers});
headers['content-length']=String(item[3]);
if(request.method==='HEAD') return new Response(null,{headers});
const bytes=typeof Uint8Array.fromBase64==='function' ? Uint8Array.fromBase64(item[2]) : (()=>{const v=atob(item[2]);const o=new Uint8Array(v.length);for(let i=0;i<v.length;i++)o[i]=v.charCodeAt(i);return o;})();
return new Response(bytes,{headers});
`;
// Bridge the already-built small Worker API as a subordinate module, then let esbuild
// inline it and the public assets together into the platform's single Worker entry.
const {build}=await import('esbuild');
await mkdir(output,{recursive:true});
await writeFile(join(output,'room-api.temporary.mjs'),api);
const entry='import api from "./room-api.temporary.mjs";\nconst tdAssets='+JSON.stringify(assets)+';\nexport default {async fetch(request,env,ctx){ const url=new URL(request.url); if(url.pathname==="/api/engine-refs" || url.pathname==="/api/players" || url.pathname==="/api/ratings" || url.pathname==="/api/rooms" || url.pathname.startsWith("/api/rooms/")) return api.fetch(request,env,ctx);\ntry {\n'+STATIC_WORKER+'\n} catch { return new Response("Invalid asset URL",{status:400,headers:{"referrer-policy":"no-referrer"}}); } }};';
await build({stdin:{contents:entry,resolveDir:output,sourcefile:'trapdoor-playtest-entry.mjs'}, outfile:join(output,'index.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'inline'});
const {unlink}=await import('node:fs/promises');
await unlink(join(output,'room-api.temporary.mjs'));
console.log(JSON.stringify({assets:Object.keys(assets).length,raw,workerBytes:(await stat(join(output,'index.js'))).size,worker:join(output,'index.js')}));

