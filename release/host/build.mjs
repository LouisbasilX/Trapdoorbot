import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const original = process.env.TRAPDOOR_REFEREE || '../trapdoor-branch/web/src/engine/trapdoorRules.ts';
const source = await readFile(original,'utf8');
function replaceOnce(source,old,next){
  if (source.split(old).length!==2) throw new Error('Pinned Trapdoor referee marker changed: '+old);
  return source.replace(old,()=>next);
}
let result=source;
result=replaceOnce(result,'  private redoSnapshots!: Snapshot[];', '  private redoSnapshots!: Snapshot[];\n  private roomPriorCounts: Record<string, number> = {};');
result=replaceOnce(result,'    this.redoSnapshots = [];\n\n    let result:', '    this.redoSnapshots = [];\n    this.roomPriorCounts = {};\n\n    let result:');
result=replaceOnce(result,'    g.redoSnapshots = this.redoSnapshots.map((s) => ({ ...s, native: false }));','    g.redoSnapshots = this.redoSnapshots.map((s) => ({ ...s, native: false }));\n    g.roomPriorCounts = { ...this.roomPriorCounts };');
result=replaceOnce(result,'  private occurrences(key: string): number {\n    let n = 0;',`  /**
   * Resume a server-owned ongoing room after its previous position. Keep counts
   * of past position keys so threefold (including castling, EP and sweep phase)
   * is judged by the original rules without replaying prior moves.
   */
  static resumeRoom(fen: string, priorCounts: Record<string, number>): TrapdoorGame {
    const game = new TrapdoorGame(fen);
    game.roomPriorCounts = { ...priorCounts };
    const key = game.positionKey();
    const prior = (game.roomPriorCounts[key] ?? 0) - 1;
    if (prior < 0) throw new Error('Room checkpoint misses current position');
    if (prior === 0) delete game.roomPriorCounts[key];
    else game.roomPriorCounts[key] = prior;
    return game;
  }

  roomPositionCounts(): Record<string, number> {
    const counts = { ...this.roomPriorCounts };
    for (const snap of this.snapshots) counts[snap.key] = (counts[snap.key] ?? 0) + 1;
    return counts;
  }

  private occurrences(key: string): number {
    let n = this.roomPriorCounts[key] ?? 0;`);
await writeFile('src/trapdoor-referee.ts',result);
await build({
  entryPoints:{index:'src/server.mjs',referee:'src/trapdoor-referee.ts'},
  outdir:'dist/server', bundle:true, format:'esm', platform:'browser',target:'es2022',minify:true,
  legalComments:'inline'
});
await writeFile('dist/server/referee.source.txt',source);

