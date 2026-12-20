import {
  TrapdoorGame,
  isRimSquare,
  promotionRankChar,
  type Color,
  type PieceSymbol,
  type TrapdoorMove,
} from './trapdoorRules';

export type EngineWeights = Record<PieceSymbol, number>;

export interface EngineOptions {
  depth?: number;
  randomness?: number;
  random?: () => number;
}

export const DEFAULT_WEIGHTS: EngineWeights = {
  p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000,
};
export const TUNABLE = ['p', 'n', 'b', 'r', 'q'] as const;
const MATE = 100000;

export function sanitizeWeights(raw: unknown): EngineWeights {
  const safe = { ...DEFAULT_WEIGHTS };
  if (typeof raw !== 'object' || raw === null) return safe;
  const input = raw as Partial<EngineWeights>;
  for (const piece of TUNABLE) {
    const value = input[piece];
    if (typeof value === 'number' && Number.isFinite(value)) {
      safe[piece] = Math.max(40, Math.min(2000, value));
    }
  }
  return safe;
}

export function scorePosition(game: TrapdoorGame, weights: EngineWeights, root: Color): number {
  const result = game.result;
  if (result) {
    if (!result.winner) return 0;
    return result.winner === root ? MATE - game.ply : -MATE + game.ply;
  }
  let score = 0;
  const sweepPressure = Math.max(0, (10 - game.pliesUntilSweep) / 10);
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const file = piece.square.charCodeAt(0) - 97;
      const rank = Number(piece.square[1]) - 1;
      const center = 3 - Math.abs(file - 3.5) - Math.abs(rank - 3.5);
      const sign = piece.color === root ? 1 : -1;
      if (game.isSwept && piece.type === 'p' && piece.square[1] === promotionRankChar(piece.color)) continue;
      const rim = !game.isSwept && isRimSquare(piece.square);
      // This static pressure is a heuristic only. Actual king falls are terminal in the rules.
      const penalty = !rim ? 0 : sweepPressure * (piece.type === 'k' ? 950 : weights[piece.type] * .45);
      score += sign * ((piece.type === 'k' ? 0 : weights[piece.type]) + center * 2 - penalty);
    }
  }
  return score;
}

function ordered(game: TrapdoorGame, weights: EngineWeights): TrapdoorMove[] {
  const priority = (m: TrapdoorMove) =>
    (m.captured ? 4 * weights[m.captured] - weights[m.piece] : 0) +
    (m.promotion ? weights[m.promotion] : 0);
  return game.moves().sort((a, b) => priority(b) - priority(a));
}

function search(game: TrapdoorGame, depth: number, weights: EngineWeights, root: Color, alpha: number, beta: number): number {
  if (depth <= 0 || game.isGameOver()) return scorePosition(game, weights, root);
  const maximizing = game.turn() === root;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of ordered(game, weights)) {
    if (!game.move(move.uci)) continue;
    const value = search(game, depth - 1, weights, root, alpha, beta);
    game.undo();
    if (maximizing) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseMove(game: TrapdoorGame, weights: EngineWeights, options: EngineOptions = {}): TrapdoorMove | null {
  const depth = Math.max(1, Math.min(3, Math.trunc(options.depth ?? 1)));
  const root = game.turn();
  const cursor = game.clone();
  const scored: Array<{ move: TrapdoorMove; score: number }> = [];
  let alpha = -Infinity;
  const randomness = Math.max(0, Math.min(1, options.randomness ?? 0));
  const random = options.random ?? Math.random;
  const explore = randomness > 0 && random() < randomness;
  for (const move of ordered(cursor, weights)) {
    if (!cursor.move(move.uci)) continue;
    const score = search(cursor, depth - 1, weights, root, explore ? -Infinity : alpha, Infinity);
    cursor.undo();
    scored.push({ move, score });
    alpha = Math.max(alpha, score);
  }
  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  const pool = explore ? Math.min(scored.length, 4) : 1;
  return scored[pool === 1 ? 0 : Math.floor(random() * pool)].move;
}
