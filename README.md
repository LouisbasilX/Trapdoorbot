# Trapdoorbot

Trapdoor Chess: a web app and a strong engine. After Black's 12th move the rim of the board drops away
(pieces on it are deleted, a king on it loses) and play continues on the 6x6 centre.

See **[docs/PLAN.md](docs/PLAN.md)** for the roadmap.

## Quick start (engine environment)

```bash
scripts/bootstrap.sh        # adds Fairy-Stockfish submodule at the pinned commit
make patches                # apply the ordered test patches in a fresh, clean submodule
make native                 # builds engine/bin/fairy-stockfish  (set ARCH=x86-64-bmi2 etc. if you like)
make smoke                  # perft(4) must print 197281
```
Needs: git, g++/clang, make. (WASM needs emscripten later.)

## Web app
See [web/README.md](web/README.md). The downloadable offline demo uses the Adaptive engine. The web app’s existing Fairy-Stockfish WASM is separate and has not been rebuilt for the new native profile.

## Native test profile

The experimental evaluation discounts at-risk rim material and encourages moving kings to safety as the drop approaches. It leaves orthodox chess and post-drop positions unchanged. Built from the pinned upstream with all three ordered patches, the native UCI binary exposes a selectable [750/42 profile](engine/presets/trapdoor-750-42.uci) (explicitly send its settings to the engine). With the third patch applied, native UCI defaults are 750/42. The benchmark and new browser bridge both select 750/42 explicitly; the old committed web WASM is unaffected.

See [full match evidence](benchmarks/README.md): the initial take lost, and the frozen native profile won on two distinct 60-game holdouts. No change is merged or deployed by these commands.
