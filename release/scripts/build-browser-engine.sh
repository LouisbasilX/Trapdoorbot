#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
mode="${1:-tuned}"
case "$mode" in baseline|tuned|tuned-safety) ;; *) echo 'usage: build-browser-engine.sh baseline|tuned|tuned-safety'; exit 2;; esac
command -v em++ >/dev/null || { echo 'Activate Emscripten 3.1.64 first'; exit 1; }
mkdir -p "$root/release/build"
out="$root/release/build/$mode"
work="$root/release/build/sources-$mode"
mkdir -p "$out"
test ! -e "$work" || { echo "Build already started at $work; use a fresh checkout or remove generated files yourself"; exit 1; }
ref="$(cat "$root/engine/FSF_COMMIT")"
if [ -n "${TRAPDOOR_PINNED_UPSTREAM:-}" ]; then
 git clone --quiet --no-local "$TRAPDOOR_PINNED_UPSTREAM" "$work"
else
 git clone --quiet https://github.com/fairy-stockfish/Fairy-Stockfish.git "$work"
fi
git -C "$work" checkout --quiet "$ref"
for patch in "$root/engine/patches/"*.patch; do
 if [ "$mode" = baseline ] && [[ "$(basename "$patch")" != 0001-* ]]; then continue; fi
 git -C "$work" apply "$patch"
done
python3 - "$work/src" "$mode" <<'PY'
from pathlib import Path
import sys
src,mode=Path(sys.argv[1]),sys.argv[2]
p=src/'main.cpp'; text=p.read_text().replace('#include <iostream>','#include <iostream>\n#include <emscripten.h>')
marker='int main(int argc, char* argv[])'
body='''extern "C" EMSCRIPTEN_KEEPALIVE void trapdoor_init() {
    const char* args[] = {"trapdoor.wasm", nullptr};
    pieceMap.init();
    variants.init();
    CommandLine::init(1, const_cast<char**>(args));
    UCI::init(Options);
    Tune::init();
    PSQT::init(variants.find(Options["UCI_Variant"])->second);
    Bitboards::init();
    Position::init();
    Bitbases::init();
    Endgames::init();
    Threads.set(1);
    Search::clear();
    Options["Use NNUE"] = std::string("false");
    Options["UCI_Variant"] = std::string("trapdoor");
    PROFILE
}

'''
profile='Options["Trapdoor King Urgency"] = std::string("750");\n    Options["Trapdoor Rim Material"] = std::string("42");' if mode!='baseline' else ''
assert marker in text
p.write_text(text.replace(marker,body.replace('PROFILE',profile)+marker))
p=src/'uci.cpp';text=p.read_text().replace('#include "xboard.h"','#include "xboard.h"\n#include <emscripten.h>')
marker='/// UCI::value() converts'
body='''extern "C" EMSCRIPTEN_KEEPALIVE void trapdoor_search(const char* moves, unsigned nodes) {
    Position pos;
    StateListPtr states;
    std::istringstream board(std::string("startpos moves ") + moves);
    position(pos, board, states);
    std::istringstream limits(std::string("nodes ") + std::to_string(nodes));
    go(pos, limits, states);
    Threads.main()->wait_for_search_finished();
}

'''
if mode=='tuned-safety':
    body += '''extern "C" EMSCRIPTEN_KEEPALIVE void trapdoor_search_allowed(const char* moves, unsigned nodes, const char* allowed) {
    Position pos;
    StateListPtr states;
    std::istringstream board(std::string("startpos moves ") + moves);
    position(pos, board, states);
    std::istringstream limits(std::string("nodes ") + std::to_string(nodes) + " searchmoves " + allowed);
    go(pos, limits, states);
    Threads.main()->wait_for_search_finished();
}

'''
assert marker in text
p.write_text(text.replace(marker,body+marker))
PY
cd "$work/src"
bash "$root/release/scripts/compile-browser-source.sh" "$out" "$mode"
cp ../Copying.txt "$out/COPYING.txt"
# Include the exact build recipe and license alongside the modified sources.
cp ../Copying.txt ./COPYING.txt
cp "$root/release/scripts/compile-browser-source.sh" ./build-playtest.sh
printf 'Upstream pin: %s\nVariant: %s\nActivate Emscripten 3.1.64, then run bash build-playtest.sh /absolute/path/to/output %s.\n' "$ref" "$mode" "$mode" > BUILD-PLAYTEST.txt
tar -czf "$out/engine-source.tar.gz" --exclude='./build' --exclude='./playtest-output' .
(cd "$out"; sha256sum stockfish.js stockfish.wasm > SHA256SUMS)
