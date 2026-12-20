# Trapdoorbot web app

The web app has two first-phase surfaces:

- `/` - play Trapdoor Chess against a local browser engine.
- `/lab` - run randomized self-play in a Web Worker and save adaptive piece weights.

The play view loads the patched Fairy-Stockfish WASM engine in a Web Worker. It supports playing
either White or Black.

## Run

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000`.

## Validate

```bash
npm run typecheck
npm run build
```

## Architecture

- `src/engine/trapdoorRules.ts` - rules oracle and game state.
- `src/engine/engine.ts` - adaptive heuristic used by the self-play lab.
- `src/workers/engine.worker.ts` - Fairy-Stockfish WASM UCI worker.
- `src/workers/selfplay.worker.ts` - million-game self-play worker.
- `src/lib/engineStorage.ts` - persisted learned weights.

The lab's learned weights are saved to browser local storage. The play view loads the WASM package
from `public/engine`.
