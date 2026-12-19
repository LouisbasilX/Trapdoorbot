#!/usr/bin/env bash
# Builds the native engine (used for testing, tuning, data generation and matches).
#   ARCH=x86-64-bmi2 scripts/build-native.sh     # override CPU target
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${ARCH:-}" ]; then
  case "$(uname -m)" in
    arm64|aarch64) ARCH=apple-silicon ;;
    *)             ARCH=x86-64-modern ;;
  esac
fi
make -C vendor/Fairy-Stockfish/src -j"$(nproc 2>/dev/null || sysctl -n hw.ncpu)" build ARCH="$ARCH" COMP="${COMP:-gcc}"
cp vendor/Fairy-Stockfish/src/stockfish engine/bin/fairy-stockfish
echo ">> built engine/bin/fairy-stockfish (ARCH=$ARCH)"
