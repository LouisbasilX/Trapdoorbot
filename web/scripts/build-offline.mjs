import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { root } from './build-core.mjs';
const require = createRequire(import.meta.url);
const chess = require.resolve('chess.js');
const read = (p) => readFileSync(p, 'utf8');
const sources = {
  'chess.js': read(chess),
  './trapdoorRules': read(join(root,'build/core/trapdoorRules.js')),
  './engine': read(join(root,'build/core/engine.js')),
  './selfplay': read(join(root,'build/core/selfplay.js')),
};
const registry = Object.entries(sources).map(([name,code]) =>
  JSON.stringify(name)+':function(module,exports,require){\n'+code.replace(/^\/\/# sourceMappingURL=.*$/gm,'')+'\n}').join(',\n');
const license = read(join(dirname(chess),'../../LICENSE')).replaceAll('*/','* /');
const bundle = '/* chess.js license:\n'+license+'\n*/\nconst requireTrap=(()=>{ const modules={'+registry+'}; const cache=Object.create(null);return function load(name){if(!Object.hasOwn(modules,name))throw Error("Missing module "+name);if(!cache[name]){const m=cache[name]={exports:{}};modules[name](m,m.exports,load);}return cache[name].exports;};})();\n';
const worker = `
self.onmessage = ({data}) => {
  try {
    if (data.type === 'train') {
      for (const trial of requireTrap('./selfplay').runExperiment(data.weights,data)) self.postMessage(trial);
    } else if (data.type === 'move') {
      const { TrapdoorGame } = requireTrap('./trapdoorRules');
      const { chooseMove,sanitizeWeights } = requireTrap('./engine');
      const game = new TrapdoorGame(data.fen);
      for (const move of data.moves) if (!game.move(move)) throw new Error('Invalid move history');
      self.postMessage({move:chooseMove(game,sanitizeWeights(data.weights),{depth:2})?.uci||null});
    }
  } catch(error){self.postMessage({error:String(error.message||error)});}
};
`;
const escapeScript = (s) => s.replace(/<\/script/gi,'<\\/script');
const html = read(join(root,'offline/shell.html'))
  .replace('__WORKER__',()=>escapeScript(bundle+worker))
  .replace('__BUNDLE__',()=>escapeScript(bundle+read(join(root,'offline/app.js'))));
const out = join(root,'build','Trapdoorbot-offline.html');
mkdirSync(dirname(out),{recursive:true});
writeFileSync(out,html);
console.log(out);
