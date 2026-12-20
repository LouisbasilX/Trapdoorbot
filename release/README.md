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

## Experimental selectable King Safety profile

**Tuned + king safety** is a distinct opt-in browser profile using the real 750/42 WASM engine, not a new strength claim or replacement for raw Tuned. Build the extra artifact with `bash release/scripts/build-browser-engine.sh tuned-safety`. Browser asset IDs keep both the pinned upstream engine source commit and distinct WASM asset SHA-256. Its exact corresponding-source download includes the constrained UCI bridge and build recipe.

- During the last two own turns, the guard leaves the engine's choice alone unless bounded minimax proof finds it can be forced to lose before/at the drop and a different legal choice guarantees survival or a win against every reply in that window. Running out of proof budget cannot produce an override.
- Slightly earlier, it only intervenes if a nonchecking piece move blocks the king's only presently legal interior exit. It verifies the alternative survives every legal immediate opponent reply; this is not a claim about the remainder of the game.
- Immediate wins, safe king moves, already-safe routine play, established double falls, and positions without a proved better move are not rewritten. Tuned chooses the replacement via a second UCI `searchmoves` query over the verified set.
- The UI labels the experimental model and shows a guard marker only when the played move was overridden. Game export records profile, exact WASM asset and guard reason with its unconstrained move, but no room credentials.
- The diagnostic fixture `king-safety-fixture.html` recreates the Take 3 Game 17 pre-Qe2 board. The recorded and current raw Tuned picks are both Qe2 under the checked 4,096-node browser run; the guard only allows Ke2 and Tuned independently returns it when constrained. This demonstrates a legal override and immediate continuation, not that the full counterfactual game would be won.

If the first-party same-origin ref route is temporarily unavailable, the browser checks the fixed public GitHub REST branches endpoint directly with omitted credentials, no referrer, bounded pagination and short caching. Only a confirmed complete result can remove a vanished ref; rate limits and partial/malformed results preserve the last known catalog. GitHub documents public [REST CORS and pagination headers](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests).

Run `node --test release/tests/king-safety.test.cjs release/tests/ref-fallback.test.cjs release/tests/wasm-guard-fixture.cjs` for the targeted checks after building. Run the existing room integration again after packaging a new build. Raw 750/42 and Main binary bytes and archived results are unchanged. The guard has not been compared in a fresh fixed-node strength suite.

## Original-layout preview
The preview preserves the visual structure and palette of the original `web/src/app/globals.css` and `web/src/components/ChessBoard.tsx` at `4ebe50d8f67f0077cb659eb6a947faf5ab44705d`. The hosted board uses the locally bundled, unmodified, attributed Cburnett standard chess SVGs under CC BY-SA 3.0 from Wikimedia Commons (see `release/client/pieces/attribution.txt`), because the original repository PNGs have no separate artwork attribution or license. Both piece styles remain images; contrast mode adds a backing. The board always has eight equally sized tracks on both axes; the fallen rim remains visible and disabled so nothing jumps. Past-board review is local to the browser and never submits or rolls back a room move.

In this preview only the optional **Tuned + king safety** profile avoids castling when any non-castling legal move exists. It asks the same underlying Tuned WASM to rank the legal non-castling options using UCI `searchmoves`. Humans, Main and raw Tuned still use unmodified castling rules and raw benchmark results do not apply to this profile. No WASM binary or GPL-covered engine source archive was modified for this JavaScript policy revision.
