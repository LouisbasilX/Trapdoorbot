import {
  TrapdoorGame,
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
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export function cloneWeights(weights: EngineWeights): EngineWeights {
  return { ...weights };
}

function pieceValue(type: PieceSymbol, weights: EngineWeights): number {
  return weights[type];
}

function evaluate(game: TrapdoorGame, weights: EngineWeights): number {
  const result = game.result;
  if (result) {
    if (!result.winner) return 0;
    return result.winner === game.turn() ? 100000 : -100000;
  }

  const side = game.turn();
  let score = 0;
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const file = piece.square.charCodeAt(0) - 97;
      const rank = Number(piece.square[1]) - 1;
      const center = 3 - Math.abs(file - 3.5) - Math.abs(rank - 3.5);
      const sign = piece.color === side ? 1 : -1;
      score += sign * (pieceValue(piece.type, weights) + center * 2);
    }
  }
  return score;
}

function search(
  game: TrapdoorGame,
  depth: number,
  weights: EngineWeights,
  root: Color,
  alpha: number,
  beta: number,
): number {
  if (depth <= 0 || game.isGameOver()) return evaluate(game, weights);

  const maximizing = game.turn() === root;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of game.moves()) {
    const next = game.clone();
    next.move(move.uci);
    const value = search(next, depth - 1, weights, root, alpha, beta);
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

export function chooseMove(
  game: TrapdoorGame,
  weights: EngineWeights,
  options: EngineOptions = {},
): TrapdoorMove | null {
  const moves = game.moves();
  if (moves.length === 0) return null;

  const depth = options.depth ?? 1;
  const root = game.turn();
  const scored = moves.map((move) => {
    const next = game.clone();
    next.move(move.uci);
    return {
      move,
      score: search(next, Math.max(0, depth - 1), weights, root, -Infinity, Infinity),
    };
  });
  scored.sort((a, b) => b.score - a.score);

  const randomness = Math.max(0, Math.min(1, options.randomness ?? 0));
  const random = options.random ?? Math.random;
  if (randomness > 0 && random() < randomness) {
    const poolSize = Math.min(scored.length, 4);
    return scored[Math.floor(random() * poolSize)].move;
  }
  return scored[0].move;
}

export function learnFromGame(
  weights: EngineWeights,
  captures: Array<{ captured: PieceSymbol; captor: Color }>,
  winner: Color | null,
): EngineWeights {
  const learned = cloneWeights(weights);
  if (!winner) return learned;

  for (const capture of captures) {
    const direction = capture.captor === winner ? 1 : -0.35;
    learned[capture.captured] = Math.max(
      40,
      Math.min(2000, learned[capture.captured] + direction * 0.08),
    );
  }
  return learned;
}
