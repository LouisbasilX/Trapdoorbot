#!/usr/bin/env bash
# One-time setup: pulls upstream Fairy-Stockfish at a pinned commit as a git submodule,
# then applies our trapdoor patch series on top of it.
#
#   FSF_URL=<your fork>  scripts/bootstrap.sh     # optional: use a fork instead of upstream
#   WITH_TRAINING=1      scripts/bootstrap.sh     # also add fastchess (match runner) as a submodule
set -euo pipefail
cd "$(dirname "$0")/.."

FSF_URL="${FSF_URL:-https://github.com/fairy-stockfish/Fairy-Stockfish.git}"
FSF_COMMIT="$(cat engine/FSF_COMMIT)"
FSF_DIR=vendor/Fairy-Stockfish

if [ ! -e "$FSF_DIR/.git" ]; then
  echo ">> adding Fairy-Stockfish submodule ($FSF_URL)"
  git submodule add "$FSF_URL" "$FSF_DIR"
fi
git submodule update --init "$FSF_DIR"

echo ">> pinning Fairy-Stockfish at $FSF_COMMIT"
git -C "$FSF_DIR" fetch --quiet origin || true
git -C "$FSF_DIR" checkout --quiet "$FSF_COMMIT"

if [ "${WITH_TRAINING:-0}" = "1" ] && [ ! -e vendor/fastchess/.git ]; then
  echo ">> adding fastchess (SPRT / match runner)"
  git submodule add https://github.com/Disservin/fastchess.git vendor/fastchess
fi

scripts/apply-patches.sh
echo ">> bootstrap done. Next: make native && make smoke"
