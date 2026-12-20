import { chooseMove, learnFromGame, type EngineWeights } from '../engine/engine';
import { TrapdoorGame, type PieceSymbol } from '../engine/trapdoorRules';

interface RunRequest {
  target: number;
  weights: EngineWeights;
}

interface Capture {
  captured: PieceSymbol;
  captor: 'w' | 'b';
}

self.onmessage = (event: MessageEvent<RunRequest>) => {
  const { target, weights } = event.data;
  let learned = { ...weights };
  let completed = 0;
  let whiteWins = 0;
  let blackWins = 0;
  let draws = 0;
  let totalPly = 0;

  while (completed < target) {
    const game = new TrapdoorGame();
    const captures: Capture[] = [];

    while (!game.isGameOver() && game.ply < 240) {
      const move = chooseMove(game, learned, {
        depth: 1,
        randomness: 0.12,
      });
      if (!move) break;
      if (move.captured) captures.push({ captured: move.captured, captor: move.color });
      game.move(move.uci);
    }

    const winner = game.result?.winner ?? null;
    if (winner === 'w') whiteWins++;
    else if (winner === 'b') blackWins++;
    else draws++;
    totalPly += game.ply;
    learned = learnFromGame(learned, captures, winner);
    completed++;

    if (completed % 1000 === 0 || completed === target) {
      self.postMessage({
        type: 'progress',
        completed,
        target,
        whiteWins,
        blackWins,
        draws,
        averagePly: totalPly / completed,
        weights: learned,
      });
    }
  }

  self.postMessage({
    type: 'done',
    completed,
    target,
    whiteWins,
    blackWins,
    draws,
    averagePly: totalPly / completed,
    weights: learned,
  });
};
