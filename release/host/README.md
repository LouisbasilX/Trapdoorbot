# Trapdoorbot public playtest rooms

A shared code admits one guest (or one read-only watch seat). No room directory or player account is required. Code possession is the invitation, so share it only with the intended guest. An invitation link uses the URL fragment. Room credentials are sent in request headers or a request body, never the URL path. The browser omits credentials from exports; the server stores only hashes of random seat tokens.

The release uses Cloudflare D1. Add binding "d1":"DB" to the hosting manifest and ship the migration in drizzle/ before publishing. Host-generated engine moves are committed only after the referee approves them and the room revision is current. The server validates chess, not the identity of engine code running on the host's device. This is a playtest, not a competitive verified match service. A watch host must keep its page connected and running engines. Rooms expire after six hours; the next room creation cleans expired records. No user profiles or chat are stored. Human hints require both players' consent and never send suggestions to the opponent.

## Endpoint contract

- POST /api/rooms creates a human room (optional hints true/false) or watch room (whiteEngine, blackEngine, optional whiteEngineCommit/blackEngineCommit). Returns {room,role:"w",token,state}.
- POST /api/rooms/join JSON {room,hints?} claims the one guest seat. The role is "b" for human rooms and "spectator" for watch rooms.
- GET /api/rooms with Authorization: Bearer <token> and X-Room-Code: <code> returns {state}.
- POST /api/rooms/moves with these headers and JSON {uci,version} accepts a legal move only with the current revision. Human seats can play only their color. Watch host can publish both colors; spectator is read-only. Stale writes return 409 with current state; illegal moves return 422. The in-repo Trapdoor referee handles the 24-ply drop, legal moves, promotion, en passant, checkmate and draws. A separate 400-ply playtest limit applies.
- GET /api/engine-refs returns {repository,status,refs:[{name,sha}],checkedAt} from the fixed public GitHub repo. Partial or unavailable upstream information never implies deletion. Browsers use only tested, provenance-pinned artifacts, not arbitrary remote source. A branch head does not automatically create an engine binary.

Revision counts include joining the room. Use moves.length for ply and state.version for writes.

## Build and checks

Run npm ci. Set TRAPDOOR_REFEREE to the exact pinned upstream trapdoorRules.ts source, then npm run build. The helper adds only a server-owned checkpoint/repetition feature to avoid replaying all history on each API write. Build the frontend separately, then run node pack-site.mjs <public-dir> <Sites-dist-directory>. Add the current manifest and D1 migration to output. The allowlist includes compiled engines, replay HTML, and corresponding source archives.

Run npm test with the three existing benchmark datasets in the canonical sibling checkout for full-history inspection. The suite also covers synchronized seats, joining races, unauthorized/stale/illegal moves, same-engine watch, and room expiry. Run node test/miniflare-integration.mjs <staged-dist/server/index.js> for a local Cloudflare Worker test against actual emulated D1. For browser testing use the platform-managed preview or the published URL; never include seat tokens or codes in a code repository or source archive.

Cloudflare publishes separate free Workers request and D1 row quotas. This is a small playtest, not an unlimited public service. Client polling pauses in background tabs. Confirm the deployed provider's actual plan before broader promotion.


## Timed and rated human play

Supported clock presets: untimed, 1+0, 3+2, 5+0, 5+3, 10+0, 15+10, 30+0. The clock starts when a guest joins (never on room creation). Server-received legal moves subtract elapsed milliseconds and add the selected increment to the mover. Browser clocks are display estimates based on snapshots; only the server decides flags. Flags are committed on the next authenticated room action or refresh, not by a background process. A finished game always stays finished. Deliberately choose another preset by making a new room, not changing the clock midgame.

Rated play is explicit and human-only. Create a persistent anonymous ranking identity with POST /api/players and JSON {}. It returns a private token and {player}; the profile can be restored by GET /api/players with Bearer token. For rated create and join, use the private token only in X-Player-Token. POST /api/rooms/preview {room} returns only invitation metadata so joiners can consent to the time control and rating. Both seats must affirm rated, have valid different identities, and cannot enable site hints. A solo/offline engine game, spectator room, unrated game, unplayed flag/resign, or safety move limit never updates Elo. Match results count after both sides have played. A no-account identity is a device credential, not a verified person; changing devices without the saved token loses access, and consenting players are not protected against users deliberately creating new identities or arranging artificial games. No prizes or competitive standings should rely on this playtest ranking.

POST /api/rooms/reconnect {room} with the saved player token recovers only that identity's rated seat and rotates its seat token. It does not reset the clock, replay history, or restart a finished game. Casual reconnect uses the original seat token. POST /api/rooms/resign {version} with current room credentials allows only a seated human after joining, without advancing a move. Stale and duplicate requests are rejected without changing the result. A clock flag already reached before a resignation is adjudicated first.

New room snapshots include timeControl, rated, clock with whiteMs, blackMs, running (w, b or null), incrementMs and serverNow (epoch milliseconds), and sanitized player stats. Rating outcome is separate: null or {whiteBefore,blackBefore,whiteDelta,blackDelta,whiteAfter,blackAfter}. GET /api/ratings returns the top 50 completed-rated-game identities sorted by Elo; no credentials, origins, or internal profile IDs. Public pseudonymous labels and aggregate game totals are visible. The commit-time ledger uses 1200 initial Elo, K=32, opposite integer deltas, and a one-row-per-room trigger. Exact integer rounding thresholds replace SQL POWER, which D1 does not allow.

Use migration drizzle/0002_trapdoor_clocks_and_elo.sql after 0001; never reorder applied migrations. Local testing previews use an isolated ephemeral D1 DB. This migration is additive: rooms created under 0001 remain casual and untimed.

