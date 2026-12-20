# Hosted playtest
Public lobby: https://trapdoor-chess-playtest.chbuike-onui-4202.chatgpt.site/

The room server is a Cloudflare Worker with a D1 DB binding. See room README and schema for setup. Keep room identifiers private to their invite links, share them directly with your friend, and never put them in URLs sent to the room API. Use the client assets produced by the release scripts, or the pinned site distribution in this prerelease. This GitHub branch is not the production default branch.

The two real Fairy-Stockfish WASM builds identify Main at 4ebe50d8 and the Tuned source at 5586f02. The native patch's default values are 750/42, while the browser bridge and benchmark also explicitly set them. The original web app's prebuilt WASM on main or the benchmark branch was not replaced. The separate last-Black-ply guard is experimental, not part of the benchmarked profile.
