import { chooseMove, sanitizeWeights, type EngineWeights } from '../engine/engine';
import { TrapdoorGame } from '../engine/trapdoorRules';

interface EngineRequest {
  moves: string[];
  movetime: number;
  mode: 'stockfish' | 'adaptive';
  weights?: EngineWeights;
}
interface StockfishModule {
  addMessageListener(listener: (message: string) => void): void;
  removeMessageListener(listener: (message: string) => void): void;
  postMessage(command: string): void;
  terminate(): void;
}
declare const Stockfish: (options?: {
  locateFile?: (path: string) => string;
  mainScriptUrlOrBlob?: string;
}) => Promise<StockfishModule>;
declare function importScripts(...urls: string[]): void;

function request(engine: StockfishModule, command: string, match: RegExp, timeout: number) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      engine.removeMessageListener(listener);
      reject(new Error('Fairy-Stockfish did not respond.'));
    }, timeout);
    function listener(message: string) {
      for (const line of message.split(/\r?\n/)) {
        if (!match.test(line.trim())) continue;
        clearTimeout(timer);
        engine.removeMessageListener(listener);
        resolve(line.trim());
        return;
      }
    }
    engine.addMessageListener(listener);
    engine.postMessage(command);
  });
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  let engine: StockfishModule | undefined;
  try {
    const { moves, movetime, mode, weights } = event.data;
    const game = new TrapdoorGame();
    for (const move of moves) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) || !game.move(move)) {
        throw new Error('Could not reconstruct the current game.');
      }
    }
    if (game.isGameOver()) {
      self.postMessage({ move: null });
      return;
    }
    if (mode === 'adaptive') {
      self.postMessage({ move: chooseMove(game, sanitizeWeights(weights), { depth: 2 })?.uci ?? null });
      return;
    }
    importScripts('/engine/stockfish.js');
    engine = await Stockfish({
      locateFile: (path) => `/engine/${path}`,
      mainScriptUrlOrBlob: '/engine/stockfish.js',
    });
    await request(engine, 'uci', /^uciok$/, 5000);
    engine.postMessage('setoption name UCI_Variant value trapdoor');
    await request(engine, 'isready', /^readyok$/, 5000);
    engine.postMessage('position startpos' + (moves.length ? ' moves ' + moves.join(' ') : ''));
    const response = await request(engine, `go movetime ${Math.max(100, Math.min(5000, Math.trunc(movetime) || 300))}`, /^bestmove\b/, 8000);
    const move = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)\b/.exec(response)?.[1] ?? null;
    if (!move || !game.moves().some((entry) => entry.uci === move)) {
      throw new Error('Fairy-Stockfish returned no compatible legal move. Switch to Adaptive or retry.');
    }
    self.postMessage({ move });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  } finally {
    engine?.terminate();
  }
};
