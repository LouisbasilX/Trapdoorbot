interface EngineRequest {
  fen: string;
  movetime: number;
}

interface StockfishModule {
  addMessageListener(listener: (message: string) => void): void;
  postMessage(command: string): void;
  terminate(): void;
}

declare const Stockfish: (options?: {
  locateFile?: (path: string) => string;
  mainScriptUrlOrBlob?: string;
}) => Promise<StockfishModule>;
declare function importScripts(...urls: string[]): void;

let enginePromise: Promise<StockfishModule> | null = null;
let pendingResolver: ((move: string | null) => void) | null = null;

function loadEngine(): Promise<StockfishModule> {
  if (!enginePromise) {
    importScripts('/engine/stockfish.js');
    enginePromise = Stockfish({
      locateFile: (path) => `/engine/${path}`,
      mainScriptUrlOrBlob: '/engine/stockfish.js',
    }).then((engine) => {
      engine.addMessageListener((message) => {
        const match = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(message);
        if (match && pendingResolver) {
          const resolve = pendingResolver;
          pendingResolver = null;
          resolve(match[1]);
        }
      });
      engine.postMessage('uci');
      engine.postMessage('setoption name UCI_Variant value trapdoor');
      return engine;
    });
  }
  return enginePromise;
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const engine = await loadEngine();
  const move = await new Promise<string | null>((resolve) => {
    pendingResolver = resolve;
    engine.postMessage('ucinewgame');
    engine.postMessage(`position fen ${event.data.fen}`);
    engine.postMessage(`go movetime ${Math.max(100, event.data.movetime)}`);
  });
  engine.terminate();
  enginePromise = null;
  self.postMessage({ move: move ? { uci: move } : null });
};
