# Trapdoorbot

Trapdoor Chess: a web app and a strong engine. After Black's 12th move the rim of the board drops away
(pieces on it are deleted, a king on it loses) and play continues on the 6x6 centre.

See **[docs/PLAN.md](docs/PLAN.md)** for the roadmap.

## Quick start (engine environment)

```bash
scripts/bootstrap.sh        # adds Fairy-Stockfish submodule at the pinned commit
make native                 # builds engine/bin/fairy-stockfish  (set ARCH=x86-64-bmi2 etc. if you like)
make smoke                  # perft(4) must print 197281
```
Needs: git, g++/clang, make. (WASM needs emscripten later.)

## Web app
See `web/README.md`.
