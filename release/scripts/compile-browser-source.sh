#!/usr/bin/env bash
set -euo pipefail
# Run from the corresponding source archive's extracted src directory.
# First activate Emscripten 3.1.64. The C++ browser bridge is already present.
out="${1:-$PWD/playtest-output}"
out="$(realpath -m "$out")"
mkdir -p "$out" build
SOURCES=(benchmark.cpp bitbase.cpp bitboard.cpp endgame.cpp evaluate.cpp main.cpp material.cpp misc.cpp movegen.cpp movepick.cpp pawns.cpp position.cpp psqt.cpp search.cpp thread.cpp timeman.cpp tt.cpp uci.cpp ucioption.cpp tune.cpp syzygy/tbprobe.cpp nnue/evaluate_nnue.cpp nnue/features/half_ka_v2.cpp partner.cpp parser.cpp piece.cpp variant.cpp xboard.cpp nnue/features/half_ka_v2_variants.cpp)
compile() { em++ -std=c++17 -O3 -pthread -DNDEBUG -DUSE_PTHREADS -DIS_64BIT -DNO_PREFETCH -DNNUE_EMBEDDING_OFF -c "$1" -o "build/${1//\//_}.o"; }
export -f compile
printf '%s\n' "${SOURCES[@]}" | xargs -P "${TRAP_BUILD_JOBS:-5}" -I{} bash -c 'compile "$1"' _ '{}'
exports='["_trapdoor_init","_trapdoor_search","_malloc","_free"]'
if [ "${2:-}" = tuned-safety ]; then
 exports='["_trapdoor_init","_trapdoor_search","_trapdoor_search_allowed","_malloc","_free"]'
fi
em++ -O3 -pthread build/*.o -o "$out/stockfish.js" \
 -sMODULARIZE=1 -sEXPORT_NAME=TrapdoorWasm -sENVIRONMENT=worker,node -sINVOKE_RUN=0 \
 -sPTHREAD_POOL_SIZE=2 -sSTACK_SIZE=8388608 -sDEFAULT_PTHREAD_STACK_SIZE=8388608 \
 -sINITIAL_MEMORY=134217728 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=536870912 \
 -sEXPORTED_FUNCTIONS="$exports" \
 -sEXPORTED_RUNTIME_METHODS='["ccall"]'
