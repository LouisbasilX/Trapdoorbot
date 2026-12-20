import { TrapdoorGame, isRimSquare, SWEEP_PLY } from '../../web/src/engine/trapdoorRules';

/**
 * Opt-in experiment only. Not wired into either benchmarked browser profile.
 * Replace a legal Black final pre-drop choice only if that move immediately
 * throws away Black's king and a legal interior king move exists instead.
 */
export function lastBlackPlyGuard(game: TrapdoorGame, picked: string) {
  const untouched = { move: picked, changed: false };
  if (game.isGameOver() || game.isSwept || game.turn() !== 'b' || game.ply !== SWEEP_PLY-1) return untouched;
  const proposed = game.clone();
  if (!proposed.move(picked)) return untouched;
  if (proposed.result?.status !== 'king-fell' || proposed.result.winner !== 'w') return untouched;
  for (const option of game.moves()) {
    if (option.piece !== 'k' || isRimSquare(option.to)) continue;
    const checked = game.clone();
    if (checked.move(option.uci) && checked.get(option.to)?.type === 'k' &&
        (checked.result === null || checked.result.winner !== 'w')) return {move:option.uci,changed:true};
  }
  return untouched;
}
