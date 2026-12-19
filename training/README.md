# training/ (stage 3 — nothing here yet)

Planned pipeline (details in ../docs/PLAN.md):

1. Tune search/eval parameters with SPSA using fastchess (`WITH_TRAINING=1 scripts/bootstrap.sh` adds it).
2. Generate self-play data with the patched native engine.
3. Train an NNUE for the `trapdoor` variant on GPU; export `.nnue`; load with the `EvalFile` UCI option.
4. SPRT-test each net against the previous one before accepting it.

Large artefacts (`data/`, `runs/`, `*.binpack`) are git-ignored. Accepted nets go in `training/nets/`.
