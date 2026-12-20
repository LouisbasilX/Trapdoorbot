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

