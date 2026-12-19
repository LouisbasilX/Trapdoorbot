# Trapdoorbot — technical plan

Goal: a very strong Trapdoor Chess engine that runs in the browser, plus the web app around it.

## 1. The core idea (Stockfish part)

Fairy-Stockfish (FSF) cannot change board size mid-game, so we do **not** switch variants at ply 24.
Instead we add a native `trapdoor` variant on the normal 8x8 board, using machinery FSF already has:

* FSF stores **wall squares** in `StateInfo::wallSquares` (used by Duck chess etc.). Walls are copied on every move,
  undone for free, and `board_bb()` is `boardBB & ~wallSquares`, so pieces cannot enter or slide through them.
* FSF already removes several pieces in one move and restores them on undo (atomic-chess blasts, `unpromotedBycatch`).

So the trapdoor is implemented inside `do_move` / `undo_move`: when the game reaches ply 24 (derived from the FEN
move counter, so no extra state in the FEN):

1. delete every piece on the 28 rim squares (remember them in `StateInfo` for undo),
2. add all rim squares to `wallSquares`,
3. clear castling rights and any en-passant square on the rim,
4. if a king was deleted -> that side loses (both -> draw),
5. from then on, pawn promotion zone = rank 7 (White) / rank 2 (Black).

Because the search itself "sees" the sweep, the engine plays plies 0-23 knowing which pieces will die. That is the
whole reason to patch the engine rather than hand off between two variants.

Files we expect to touch: `position.cpp/h` (do/undo, set-from-FEN, keys), `variant.h/.cpp` + `parser.cpp`
(new options, e.g. `trapdoorPly = 24`), `movegen.cpp` / `position.h` (dynamic promotion zone), game-end detection.
Patches live in `engine/patches/` and are applied on top of a pinned upstream commit (`engine/FSF_COMMIT`).

**Risks:** zobrist / pawn / material keys must be updated correctly on sweep; undo must restore everything;
NNUE accumulator must be refreshed on sweep (not an issue until stage 3). Mitigation: stage 1 validation below.

## 2. Stages

| Stage | What | Done when |
|---|---|---|
| 0 | Environment: pinned submodule, build scripts, smoke test | `make native && make smoke` passes (done) |
| 1 | Native `trapdoor` variant patch | Perft from random positions (incl. plies 20-30) **matches `TrapdoorGame` in `web/src/engine/trapdoorRules.ts`** move-for-move; king-fall, promotion and undo cases covered |
| 2 | WASM build + web worker | Browser plays full games; UCI engine in `src/workers/engine.worker.ts` |
| 3 | Strength: tuning, then NNUE, then book | Each step beats the previous version in an SPRT match |
| 4 | UI integration | Play vs engine, eval bar, analysis |

### Stage 1 validation (why the TS rules matter)
`TrapdoorGame` is the **oracle**. A script generates thousands of random positions by random playouts, runs
`go perft N` in the native engine and compares against the oracle's move counts. Any mismatch = a bug in the C++ patch.

### WASM (stage 2) — note
`ffish.js` (`src/Makefile_js`) is only a board/rules library and **has no search**. The browser engine has to be the
UCI WebAssembly port (the `fairy-stockfish.wasm` project), built from *our patched* sources. The build recipe
must be confirmed against that project when we reach this stage; emscripten is not available in the dev sandbox
used to write this plan, so `scripts/build-wasm.sh` is a stub.

## 3. Training / strength

Order matters — cheapest gains first.

1. **Search + classical eval (free):** the patched engine alone, with sane `variants.ini` piece values.
2. **Tuning:** SPSA / match-based tuning of eval and search parameters using `fastchess` (SPRT). Cheap, CPU only.
3. **NNUE:** train a network for the `trapdoor` variant.
   * Data: self-play at fixed depth from randomised openings (random first 6-8 plies, filtered for balance);
     label = search score blended with game result. Labels are only meaningful because the engine is sweep-aware.
   * Upstream FSF has no built-in data generator (only `export_net`), so we need the variant NNUE tooling
     described on the FSF NNUE wiki (`variant-nnue-pytorch` + a data-gen tool). **To be confirmed in stage 3**, along
     with whether the feature set needs changing for the rim/wall squares.
   * Train on GPU; iterate: net v1 -> generate data with v1 -> train v2 (2-3 generations is typical).
4. **Opening book (optional):** plies 0-23 are the most sweep-sensitive; self-play book of the best lines.

**Measuring strength:** `fastchess` SPRT (e.g. elo0=0, elo1=5), fixed time control, openings from a random 8-ply
suite, always against the previous version. Baselines to keep: (a) stock FSF playing plain chess then the 6x6 variant
(hand-off), (b) each tagged release of ours.

## 4. Repo layout

```
web/        Next.js app + TrapdoorGame (rules oracle)
engine/     patches/, variants/, bin/ (build output), FSF_COMMIT
vendor/     Fairy-Stockfish (submodule, created by bootstrap)
training/   data-gen and NNUE training (stage 3)
tools/      perft comparison, match scripts (stage 1+)
scripts/    bootstrap / build / smoke test
docs/       this plan
```
