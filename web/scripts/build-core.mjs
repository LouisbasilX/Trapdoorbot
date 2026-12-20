import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
export const root = fileURLToPath(new URL('../', import.meta.url));

const result = spawnSync(process.execPath, [
  join(root, 'node_modules/typescript/bin/tsc'), '--target', 'es2020', '--module', 'commonjs',
  '--moduleResolution', 'node', '--strict', '--skipLibCheck', '--rootDir', 'src/engine',
  '--outDir', 'build/core', 'src/engine/trapdoorRules.ts', 'src/engine/engine.ts', 'src/engine/selfplay.ts', 'src/engine/kingSafety.ts',
], { cwd: root, stdio: 'inherit' });
if (result.error || result.status !== 0) throw result.error ?? new Error('Could not compile shared Trapdoor code.');
