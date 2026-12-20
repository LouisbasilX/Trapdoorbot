# Trapdoorbot web app · test branch

`/` plays the variant. Choose **Fairy-Stockfish**, the committed WASM engine, or **Adaptive**, the independent adjustable TypeScript heuristic. **Self-play Lab** (`/lab`) trains the Adaptive opponent only; it does not change or train the WASM binary or an NNUE net. Play supports both colors and holds the board while browsing past moves.

## Start locally

```sh
cd web
npm ci
npm run dev
```

Open http://localhost:3000. The WASM engine needs the app's cross-origin isolation headers; plain file/www hosting is not equivalent. The previous WASM build is deliberately unchanged here. The new native search-state patch is not in it; rebuild and retest all browser artifacts before considering promotion. Nothing in this branch is deployed.

## Offline preview

```sh
npm run offline
```

Open `build/Trapdoorbot-offline.html` in a normal browser. No server, CDN, or login needed. It contains the same TS rules and Adaptive worker, not WASM Fairy-Stockfish. It also has local two-player mode and a one-click exercise for the drop and surviving en passant. Build output is not committed.

## Self-play policy

- Seeded candidate proposals modify only finite, bounded piece weights. Match current weights at identical depth in two colors; keep the baseline frozen during evaluation.
- Each evaluation uses fresh openings distinct from training and swaps colors from each starting position. Results report W/D/L separately from ply cutoffs. Progress updates after every pair; Stop terminates the worker.
- The 2-pair smoke run cannot promote. Promotion is limited to a completed experiment with at least 24 opening pairs, no cutoffs, a changed candidate, and a conservative one-sided lower bound above 50%. A tuned result must not be presented as an Elo rating, a win against Stockfish or proof of broad strength. Repeated seed selection would invalidate an out-of-sample claim; agree on a fixed held-out suite before comparing candidates.
- An approved candidate must also be explicitly saved. It is stored locally for Adaptive play; resetting the lab restores defaults. Existing legacy, unvalidated weights do not get promoted.

## Verify

```sh
npm test                   # rules, search, seeded self-play; native tests if the binary exists
npm run typecheck
npm run build
npm run offline
# Before these optional tests, start the production build locally for NEXT_TEST_URL.
python -m playwright install chromium
NEXT_TEST_URL=http://localhost:3000 python tests/browser-smoke.py
```

Native checks look for `../engine/bin/fairy-stockfish`; set `STOCKFISH` to an official **orthodox** Stockfish executable to run the independent pre-drop comparison. Run the targeted experiment with `node tests/selfplay-smoke.cjs` after building the core.

See [the rules decision record](../docs/RULES-AND-VALIDATION.md) for public evidence, local rules, and production blockers.
