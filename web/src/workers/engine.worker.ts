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

function requestBestMove(engine: StockfishModule, fen: string, movetime: number) {
  return new Promise<string | null>((resolve, reject) => {
    let sent = false;
    let variant = false;
    function send() {
      if (sent) return;
      sent = true;
      // The committed Asyncify build can lose individual commands across startup
      // waits. Its input queue accepts this fixed, ordered batch in one turn.
      engine.postMessage('uci');
      engine.postMessage('setoption name Use NNUE value false');
      engine.postMessage('setoption name UCI_Variant value trapdoor');
      engine.postMessage('isready');
      // This old WASM crashes replaying "position startpos moves". TS still
      // reconstructs complete history for adjudication; the bot sees current FEN.
      engine.postMessage(`position fen ${fen}`);
      engine.postMessage(`go movetime ${Math.max(100, Math.min(5000, Math.trunc(movetime) || 300))}`);
    }
    const fallback = setTimeout(send, 550);
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Fairy-Stockfish did not respond.'));
    }, 11000);
    function cleanup() {
      clearTimeout(timeout);
      clearTimeout(fallback);
      engine.removeMessageListener(listener);
    }
    function listener(message: string) {
      for (const raw of message.split(/\r?\n/)) {
        const line = raw.trim();
        if (!sent && line.startsWith('Fairy-Stockfish')) setTimeout(send, 70);
        if (/^info string variant trapdoor\b/.test(line)) variant = true;
        if (/memory access out of bounds|^worker sent an error/.test(line)) {
          cleanup();
          reject(new Error('The committed WASM engine crashed. Try Adaptive.'));
          return;
        }
        if (!/^bestmove\b/.test(line)) continue;
        cleanup();
        if (!variant) {
          reject(new Error('Fairy-Stockfish did not confirm the Trapdoor variant.'));
          return;
        }
        resolve(/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)\b/.exec(line)?.[1] ?? null);
        return;
      }
    }
    engine.addMessageListener(listener);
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
    const asset = (path: string) => new URL(`/engine/${path}`, self.location.origin).href;
    engine = await Stockfish({
      locateFile: asset,
      mainScriptUrlOrBlob: asset('stockfish.js'),
    });
    const move = await requestBestMove(engine, game.fen(), movetime);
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
