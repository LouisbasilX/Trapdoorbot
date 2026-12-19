#!/usr/bin/env bash
# Applies engine/patches/*.patch (in order) to the pinned Fairy-Stockfish checkout.
# Idempotent: resets the submodule's working tree to the pinned commit first.
set -euo pipefail
cd "$(dirname "$0")/.."
FSF_DIR=vendor/Fairy-Stockfish
git -C "$FSF_DIR" reset --hard --quiet "$(cat engine/FSF_COMMIT)"
git -C "$FSF_DIR" clean -fdq
shopt -s nullglob
patches=(engine/patches/*.patch)
if [ ${#patches[@]} -eq 0 ]; then echo ">> no patches yet (stock Fairy-Stockfish)"; exit 0; fi
for p in "${patches[@]}"; do
  echo ">> applying $p"
  git -C "$FSF_DIR" apply --whitespace=nowarn "../../$p"
done
