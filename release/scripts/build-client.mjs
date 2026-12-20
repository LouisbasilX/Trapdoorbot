import {cpSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {root as webRoot} from '../../web/scripts/build-core.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.argv[2]||join(root,'build','public');
const read=f=>readFileSync(f,'utf8');
const sha=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
mkdirSync(out,{recursive:true});
for(const name of ['index.html','app.css','client.js','ui-helpers.js','engine-worker.js','engine-refs.js','king-safety-fixture.html','king-safety-fixture.js'])cpSync(join(root,'client',name),join(out,name));
cpSync(join(root,'client','pieces'),join(out,'pieces'),{recursive:true});
const require=createRequire(join(webRoot,'package.json'));
const chess=require.resolve('chess.js');
const src={'chess.js':read(chess)};
for(const name of ['trapdoorRules','engine','kingSafety'])src['./'+name]=read(join(webRoot,'build','core',name+'.js'));
const modules=Object.entries(src).map(([k,v])=>JSON.stringify(k)+':function(module,exports,require){\n'+v.replace(/^\/\/# sourceMappingURL=.*$/gm,'')+'\n}').join(',\n');
const license=read(join(dirname(chess),'../../LICENSE')).replaceAll('*/','* /');
writeFileSync(join(out,'core.js'),'/* chess.js license:\n'+license+'\n*/\nvar requireTrap=(()=>{const entries={'+modules+'};const cache=Object.create(null);return function load(name){if(!Object.hasOwn(entries,name))throw Error("Unknown module "+name);if(!cache[name]){const m=cache[name]={exports:{}};entries[name](m,m.exports,load);}return cache[name].exports;};})();\n');
const registry=JSON.parse(read(join(root,'engine-registry.json')));
const manifest=[];
for(const r of registry){
 if(!/^[a-z][a-z0-9-]{1,30}$/.test(r.id)||! /^[a-f0-9]{40}$/.test(r.commit)||! /^[a-z][a-z0-9-]{1,30}$/.test(r.build))throw Error('Invalid pinned engine registration');
 const engine=join(root,'build',r.build), relative='engines/'+r.id+'/'+r.commit.slice(0,12), target=join(out,relative);
 const files=['stockfish.js','stockfish.wasm','stockfish.worker.js','COPYING.txt','engine-source.tar.gz'];
 if(!files.every(f=>existsSync(join(engine,f)))){
  manifest.push({...r,kind:'native-wasm',available:false});
  continue;
 }
 mkdirSync(target,{recursive:true});
 for(const f of files)cpSync(join(engine,f),join(target,f));
 manifest.push({...r,kind:'native-wasm',available:true,
   entry:'./'+relative+'/stockfish.js',source:'./'+relative+'/engine-source.tar.gz',
   sha256:Object.fromEntries(files.map(f=>[f,sha(join(target,f))]))});
}
mkdirSync(join(out,'replays'),{recursive:true});
for(const id of ['01','02','03'])cpSync(join(root,'..','benchmarks','take-'+id,'replay.html'),join(out,'replays','take-'+id+'.html'));
writeFileSync(join(out,'engine-catalog.json'),JSON.stringify(manifest,null,2)+'\n');
writeFileSync(join(out,'_headers'),'/*\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: require-corp\n  Referrer-Policy: no-referrer\n');
console.log(out,manifest.map(m=>[m.id,m.available,m.commit]));
