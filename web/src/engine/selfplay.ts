import { chooseMove, sanitizeWeights, TUNABLE, type EngineWeights } from './engine';
import { TrapdoorGame, type Color } from './trapdoorRules';

export interface ExperimentConfig {
  pairs: number;
  seed: number;
  maxPly?: number;
  depth?: number;
}
export interface MatchScore {
  wins: number;
  draws: number;
  losses: number;
  truncated: number;
  plies: number;
}
export interface Trial {
  stage: 'training' | 'evaluation' | 'done';
  completed: number;
  target: number;
  candidate: EngineWeights;
  score: MatchScore;
  lowerBound: number;
  promoted: boolean;
  seed: number;
}

export function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function opening(seed: number): TrapdoorGame {
  const game = new TrapdoorGame();
  const rng = randomSource(seed);
  for (let index = 0; index < 8 && !game.isGameOver(); index++) {
    const moves = game.moves();
    if (!moves.length) break;
    game.move(moves[Math.floor(rng() * moves.length)].uci);
  }
  return game;
}

function play(
  initial: TrapdoorGame, white: EngineWeights, black: EngineWeights, maxPly: number, depth: number,
): { winner: Color | null; truncated: boolean; ply: number } {
  const game = initial.clone();
  while (!game.isGameOver() && game.ply < maxPly) {
    const move = chooseMove(game, game.turn() === 'w' ? white : black, { depth });
    if (!move || !game.move(move.uci)) throw new Error('Self-play engine failed to return a legal move.');
  }
  return { winner: game.winner, truncated: !game.isGameOver(), ply: game.ply };
}

function pair(initial: TrapdoorGame, candidate: EngineWeights, incumbent: EngineWeights, maxPly: number, depth: number) {
  const score: MatchScore = { wins: 0, draws: 0, losses: 0, truncated: 0, plies: 0 };
  for (const color of ['w', 'b'] as const) {
    const game = play(initial, color === 'w' ? candidate : incumbent, color === 'b' ? candidate : incumbent, maxPly, depth);
    score.plies += game.ply;
    if (game.truncated) score.truncated++;
    // A cutoff is not a completed draw. Report it separately and penalize the candidate in the gate.
    else if (!game.winner) score.draws++;
    else if (game.winner === color) score.wins++;
    else score.losses++;
  }
  return score;
}

export function promotionGate(score: MatchScore, pairs: number) {
  const value = pairs > 0 ? (score.wins + .5 * score.draws) / (2 * pairs) : 0;
  // Paired results are bounded [0,1]; count independent seeded openings, not individual games.
  const lowerBound = pairs > 0 ? Math.max(0, value - Math.sqrt(Math.log(20) / (2 * pairs))) : 0;
  return { lowerBound, promoted: pairs >= 24 && lowerBound > .5 && score.truncated === 0 };
}

export function* runExperiment(raw: EngineWeights, config: ExperimentConfig): Generator<Trial> {
  const pairs = Math.max(1, Math.min(48, Math.trunc(config.pairs) || 1));
  const seed = config.seed >>> 0;
  const maxPly = Math.max(24, Math.min(160, Math.trunc(config.maxPly ?? 100) || 100));
  const depth = Math.max(1, Math.min(2, Math.trunc(config.depth ?? 1) || 1));
  const base = sanitizeWeights(raw);
  const trainRng = randomSource(seed ^ 0x106aa070);
  const evalRng = randomSource(seed ^ 0x9e3779b9);
  let candidate = { ...base };
  const score: MatchScore = { wins: 0, draws: 0, losses: 0, truncated: 0, plies: 0 };

  // Generate distinct opening lines up front, with a disjoint training/evaluation split.
  const openings = new Set<string>();
  function fresh(rng: () => number) {
    for (let attempt = 0; attempt < 500; attempt++) {
      const initial = opening(Math.floor(rng() * 4294967296));
      const key = initial.fen().split(' ').slice(0, 4).join(' ');
      if (!openings.has(key)) {
        openings.add(key);
        return initial;
      }
    }
    throw new Error('Could not generate a distinct opening.');
  }

  for (let index = 0; index < 4; index++) {
    const initial = fresh(trainRng);
    const piece = TUNABLE[Math.floor(trainRng() * TUNABLE.length)];
    const step = Math.max(8, Math.round(candidate[piece] * .15)) * (trainRng() < .5 ? -1 : 1);
    const proposal = sanitizeWeights({ ...candidate, [piece]: candidate[piece] + step });
    const fit = pair(initial, proposal, candidate, maxPly, depth);
    if (fit.wins > fit.losses && fit.truncated === 0) candidate = proposal;
    yield { stage: 'training', completed: index + 1, target: 4, candidate: { ...candidate }, score: fit, lowerBound: 0, promoted: false, seed };
  }

  for (let index = 0; index < pairs; index++) {
    const result = pair(fresh(evalRng), candidate, base, maxPly, depth);
    for (const key of Object.keys(score) as Array<keyof MatchScore>) score[key] += result[key];
    const verdict = promotionGate(score, index + 1);
    const done = index + 1 === pairs;
    const changed = TUNABLE.some((piece) => candidate[piece] !== base[piece]);
    yield {
      stage: done ? 'done' : 'evaluation', completed: index + 1, target: pairs, 
      candidate: { ...candidate }, score: { ...score }, lowerBound: verdict.lowerBound,
      promoted: done && changed && verdict.promoted, seed,
    };
  }
}
