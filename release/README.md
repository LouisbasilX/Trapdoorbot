# Trapdoorbot browser playtest

This release is separate from the original Next.js app and from both benchmark profiles' source history. The newer two browser engines are built from the same pinned Fairy-Stockfish upstream and branch patches as the native test. Both use the new full-history WASM bridge (not the legacy WASM FEN workaround). Branch 2 explicitly selects the tested 750/42 preset; the third patch also uses 750/42 defaults in a native rebuild. The legacy WASM distributed by the old Next.js app remains unchanged.

- **Vs bot:** the player picks a model and a side; Practice Hint uses the displayed independently selected engine. Tuned is the preferred default when its corresponding ref is verified and installed.
- **Friend room:** the creator plays White. A guest pastes the generated 16-character room ID or follows a fragment-only invite. Hints require opt-in by both players. Rooms are private by key and seat token, not by restricting the public lobby.
- **Watch bots:** select both model slots, including the same model twice. A single host runs both engines in either local or shared mode. Room observers see the validated host move stream, not two independent games.
- **Archive:** 180 fixed recorded engine games (all starts, wins, losses and draws), with no attempt to resurrect deleted branches as playable model choices. The initial native candidate lost; frozen 750/42 won two held-out suites. Those are native fixed-node results, not a new browser strength claim.
- **Export:** game JSON contains history, FEN, phase, and any recorded engine commits and presets. It omits codes, authorization tokens, and storage identifiers.
- **Appearance:** sage, slate and oak boards; classic pieces and high-contrast tiles. Preferences stay on the current browser.

## Build and host

Run `npm ci` in `web`, activate Emscripten 3.1.64, then from the repository root:

```sh
bash release/scripts/build-browser-engine.sh baseline
bash release/scripts/build-browser-engine.sh tuned
node release/scripts/build-client.mjs
```

The last command emits `release/build/public`. The public directory by itself serves local play, practice and replay; remote seats need the separate same-origin Worker room API and a D1 database with its supplied migration. Send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` from the public lobby and its dependencies for pthread WASM to run. No third-party runtime CDN is needed. The Worker should serve .wasm as `application/wasm` and downloads with the declared MIME. GPL license and exact corresponding source archives live alongside each engine; keep them when serving binaries.

Catalog entries pin both source commit and artifact digest. `/api/engine-refs` gives confirmed complete branch refs or unavailable. A confirmed deletion removes the engine from the live selectors, not archived replays. A changed ref is unavailable until that artifact is rebuilt; temporary failures aren't deletions. One explicitly audited exception is the video-proof-only `dc92cbe` descendant of engine source `5586f02`, which retains that exact engine artifact.

## Verification

`release/tests/integration.mjs` exercises the client state through a test DOM against the real room Worker backed by independent request sessions and SQLite, invoking both actual WASM modules through Node worker threads; set `JSDOM_MODULE` to installed jsdom 26.1.0, and optionally pass public build / Worker / D1 migration paths. For browser release, separately test isolation headers, actual Web Workers, mobile layout and two room tabs or devices. The strongest native preset and browser regressions remain separate evidence.

## Optional last-move experiment, not enabled

The pure guard under `release/experimental` can save Black only when its legal ply-23 choice immediately yields a one-king loss and another legal king move reaches the interior. It does not change the app's benchmarked raw 750/42 selection. It cannot prevent a king being boxed in earlier, and intentionally does not modify already-safe or double-fall outcomes. For example, in replay Take 3 game 17, White could play Ke2 through ply 12, but then its own queen blocked e2 until Qxh5 and ...Bg4 attacked e2 at White's final move. A Black-only safeguard does not cure that White loss.
