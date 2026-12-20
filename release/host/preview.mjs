import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  host:{type:'string'},port:{type:'string'},strictPort:{type:'boolean'},
}});
const [site='../../dist/server/index.js', schema='drizzle/0001_trapdoor_rooms.sql'] = positionals;
const port=Number(values.port || process.env.PORT || 3000);
if(!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid preview port');
const host=values.host || process.env.HOST || process.env.HOSTNAME_FOR_PREVIEW || '0.0.0.0';
const script=await readFile(resolve(site),'utf8');
const runtime=new Miniflare(convertV4MiniflareOptions({
  host,port,name:'trapdoor-playtest-preview',
  compatibilityDate:'2026-01-02',
  modules:[{type:'ESModule',path:'playtest.mjs',contents:script}],
  d1Databases:{DB:'trapdoor-playtest-preview-ephemeral'}
}));
try {
  const db=await runtime.getD1Database('DB');
  for (const migration of [resolve(schema), resolve(dirname(schema),'0002_trapdoor_clocks_and_elo.sql')]) {
    const sql=await readFile(migration,'utf8');
    for (const statement of sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean)) {
      await db.prepare(statement).run();
    }
  }
  await runtime.ready;
  console.log('Trapdoor playtest ready; volatile local preview rooms only.');
  await new Promise(resolve=>{
    process.on('SIGTERM',resolve);
    process.on('SIGINT',resolve);
  });
} finally {await runtime.dispose();}

