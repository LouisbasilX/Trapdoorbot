#!/usr/bin/env bash
# STAGE 2 - not implemented yet. See docs/PLAN.md section "WASM".
# ffish.js (src/Makefile_js) is only a board/rules library: it has NO search.
# The browser engine must be the UCI WebAssembly port (fairy-stockfish.wasm), built from OUR patched sources.
command -v emcc >/dev/null || { echo "emscripten (emcc) not found. Install emsdk first: https://emscripten.org"; exit 1; }
echo "TODO (stage 2): build UCI wasm from vendor/Fairy-Stockfish + patches"; exit 1
