#!/usr/bin/env bash
# Sanity check: the built engine reproduces the known chess perft number from the start position.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(printf 'uci\nsetoption name UCI_Variant value chess\nposition startpos\ngo perft 4\nquit\n' | engine/bin/fairy-stockfish 2>&1)
echo "$OUT" | grep -i "nodes searched" || { echo "$OUT" | tail -5; exit 1; }
echo "$OUT" | grep -q "Nodes searched: 197281" && echo "OK: perft(4) = 197281" || { echo "FAIL: unexpected perft"; exit 1; }
