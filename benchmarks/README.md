# Test-branch evidence

- [Take 1 head-to-head](take-01/RESULTS.md): branch native lost to untouched main, 21–12–27 from 60 games. Do not replace main on this result. Single-king falls split 9–9; all six net losses came from checkmates (12 wins, 18 losses), so an evacuation fix alone is not proof of better play.
- Open [the local replay](take-01/replay.html) in a browser to inspect every game, including all losses and draws.
- [Adaptive experiment smoke log](adaptive-selfplay-smoke.jsonl): seed 20261220, 4 training pairs plus 2 evaluation pairs, limit 64 plies. No weights changed or promoted. This test is separate from the native match.

Running the native comparison again requires separate main and candidate clones/binaries built with the same toolchain. From this repository root, run:

```sh
(cd web && node scripts/build-core.mjs)
mkdir -p /tmp/trapdoor-take-repro
node tools/run-match.cjs web/build/core/trapdoorRules.js /path/to/main-fairy-stockfish /path/to/branch-fairy-stockfish /tmp/trapdoor-take-repro/games.jsonl 20261220 4096 4 30
node tools/make-evidence.cjs web/build/core/trapdoorRules.js /tmp/trapdoor-take-repro/games.jsonl 'Reproduction' 'Frozen seed and identical engine budgets.'
```

The runner refuses to overwrite a raw match file. Hardware/compiler differences may change the log. Do not reuse a held-out suite for tuning or discard unfavorable results.
