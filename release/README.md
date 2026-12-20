# Trapdoor browser playtest

The public lobby offers **Main** and **Branch 2**. No native benchmark, original Next.js engine, or rules on Main were changed. Branch 2 adds bounded exact proof near the drop, while retaining the earlier king-safety policy. The targeted 24-position browser-engine test found all four available forced wins with the new proof versus three each for previously deployed Branch 2 and Main. This is not an overall strength or Elo claim.

- Bot Elo settings go through the real native UCI adapter; targets are not measured Trapdoor ratings. Max is uncapped and uses 16,384 primary search nodes. Either bot can lose.
- Timed and opt-in rated human play use server-owned clocks and anonymous browser-local player identities. Elo settles only once per completed eligible game. No hints or game review during active rated play, and no rating changes for casual or bot games.
- Postgame review uses the pinned variant engine plus exact tactical proof for its Brilliant label. Puzzle Lab verifies historical and shared positions off the main thread.
- Both frozen binary and source artifacts, SHA-256 values and licenses are under `browser-assets/engines/`. The earlier artifact hashes remain in archived outputs; do not relabel those games.

## Run the exact browser distribution

From `release/host` install the lockfile with `npm ci`, then run:

```sh
TRAPDOOR_REFEREE=referee.upstream.ts node build.mjs
node pack-site.mjs ../browser-assets dist/integration
node test/miniflare-integration.mjs
node preview.mjs dist/integration/server/index.js drizzle
```

Deploy the integrated ES-module Worker with a D1 binding named `DB`; apply the ordered migrations before replacing the Worker. Lightweight hosting needs to send the included COOP/COEP headers and the right MIME types for WASM. Static hosting alone does not provide shared rooms, ratings, or clocks. No app account, key, or project identifier is part of this checkout.
