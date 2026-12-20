# Test-branch evidence

## Native candidate holdouts (fixed 750/42 profile)

| Run | Paired openings | Nodes per move on both sides | W–D–L against untouched main | Points |
| --- | ---: | ---: | ---: | ---: |
| [Take 1, search-state fixes only](take-01/RESULTS.md) | 30 | 4,096 | 21–12–27 | 45.0% |
| [Take 2, frozen 750/42](take-02/RESULTS.md) | 30 | 4,096 | 53–3–4 | 90.8% |
| [Take 3, same frozen 750/42](take-03/RESULTS.md) | 30 | 16,384 | 52–4–4 | 90.0% |

Take 2 and Take 3 are independent opening suites; 0 invalid games and 0 ply cutoffs in both. The [240/15](tune-240-15/RESULTS.md), [480/28](tune-480-28/RESULTS.md) and [750/42](tune-750-42/RESULTS.md) selection runs share a separate training seed. Preserve all three sets even when a choice loses. No production Elo claim. Native test evidence only; shipped WASM and the Adaptive demo are different opponents. A [separate native rebuild](reproduction-take-02/COMPARISON.json) had a different binary hash but reproduced the full Take 2 move sequence, result, and logged search depth/node data for all 60 games; this is a reproducibility check, not another independent holdout.

## Files and command lines

- [Take 1 head-to-head](take-01/RESULTS.md): branch native lost to untouched main, 21–12–27 from 60 games. Do not replace main on this result. Single-king falls split 9–9; all six net losses came from checkmates (12 wins, 18 losses), so an evacuation fix alone is not proof of better play.
- Open [Take 1](take-01/replay.html), [Take 2](take-02/replay.html), or [Take 3](take-03/replay.html) offline to step through the real games, including every loss and draw.
- [Adaptive experiment smoke log](adaptive-selfplay-smoke.jsonl): seed 20261220, 4 training pairs plus 2 evaluation pairs, limit 64 plies. No weights changed or promoted. This test is separate from the native match.

Running the native comparison again requires separate main and candidate clones/binaries built with the same toolchain. From this repository root, run:

```sh
(cd web && node scripts/build-core.mjs)
mkdir -p /tmp/trapdoor-take-repro
node tools/run-match.cjs web/build/core/trapdoorRules.js /path/to/main-fairy-stockfish /path/to/branch-fairy-stockfish /tmp/trapdoor-take-repro/games.jsonl 20261220 4096 4 30
node tools/make-evidence.cjs web/build/core/trapdoorRules.js /tmp/trapdoor-take-repro/games.jsonl 'Reproduction' 'Frozen seed and identical engine budgets.'
```

The runner refuses to overwrite a raw match file. Hardware/compiler differences may change the log. Do not reuse a held-out suite for tuning or discard unfavorable results.

To reproduce the tuned native suites with the branch profile patch built, set both UCI configuration overrides, with one run per new directory:

```sh
TRAP_KING_URGENCY=750 TRAP_RIM_MATERIAL=42 node tools/run-match.cjs web/build/core/trapdoorRules.js /path/to/main-fairy-stockfish /path/to/branch-fairy-stockfish /tmp/NEW-DIR/games.jsonl 20261222 4096 3 30
# Independent deeper holdout: change seed to 20261223 and node limit to 16384.
```
