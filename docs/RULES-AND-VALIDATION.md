# Trapdoor rules and verification record

## Verified public mechanic

[Chess.com’s organizer announcement](https://www.chess.com/news/view/announcing-trap-door-chess) and [variant page](https://www.chess.com/variants/trap-door) identify the Beast Games variant. Standard starting chess lasts through Black's 12th legal move. The 28 outer squares, including every piece on them, then disappear together. A king caught on the rim loses; surviving play takes place on b2:g7. This project is not affiliated with Chess.com.

## Repository decisions, not confirmed Chess.com parity

- If both kings fall the result is a draw. A game already ended by the ordinary-chess check before the drop does not continue in the TS rules.
- Promotion after the drop is on rank 7 (White) or rank 2 (Black), with ordinary Q/R/B/N selection. A pawn already there at the drop is not automatically promoted.
- Neither side retains castling after the drop. A still-legal interior en passant survives. The rule 50 clock is reset when the drop occurs and keeps counting on later moves.
- The C++ search and TS board are separate implementations. Sampled legal-move parity is not proof of every edge case. In particular, establish exact ordering of simultaneous pre-drop terminal results before treating the C++ engine as a production reference.

## What was fixed

The original adaptive search evaluated leaves from whichever player had the turn, then maximized/minimized as if scores used a fixed root color. That changes the sign on odd depths. The test branch always scores from the root color. The play view previously ignored the lab’s saved weights; Adaptive is now an explicit mode.

The TS wrapper now recomputes move annotation against the final board at the drop and retains a later post-sweep FEN's halfmove clock. The website rejects stale engine replies after reset and validates every engine move with the rule engine. The worker rebuilds the actual move history in TypeScript for adjudication. This old WASM binary was observed crashing on UCI move replay, so it receives the current rule-derived FEN for search; its search does not have the earlier repetition history. The browser sends a fixed, ordered UCI batch after startup to avoid the installed Asyncify runtime dropping early commands.

The native test patch fixes the removed material-count index and excludes kings from non-pawn-material subtraction, matching upstream’s state accounting. Its transposition-table lookup also distinguishes identical-looking boards with different drop countdowns; the underlying repetition key is otherwise unaffected. Existing shipped WASM binaries have **not** been rebuilt from this patch or the experimental profile. The third native patch adds opt-in urgency for rim kings and a percentage penalty for at-risk rim pieces before the drop. Both terms are symmetric, turn off after the drop, and do not affect ordinary chess. The frozen 750/42 values are in the presets folder and are also the default values of the native profile patch. The benchmark sets them explicitly; the legacy built-in WASM is unaffected.

## Verification sources and production gate

- [Stockfish UCI protocol](https://official-stockfish.github.io/docs/stockfish-wiki/UCI-%26-Commands.html) and [Stockfish 19 release](https://github.com/official-stockfish/Stockfish/releases/tag/sf_19): standard-mode move generation/perft only. They do not implement Trapdoor Chess.
- The pinned [Fairy-Stockfish upstream source](https://github.com/fairy-stockfish/Fairy-Stockfish/tree/4779441312a5ddfbee5e340ce46a6b95d23cd421) is the reference for native state updates. Run `make patches` only in a clean engine submodule clone: that existing command resets the submodule.
- Before production, rebuild the WASM engine and verify native/browser move-set, terminal-state, and replay parity; add more adversarial fixtures (including drop-versus-checkmate), then run a pre-registered paired match against a frozen baseline under equal resources. A short smoke run verifies the machinery, not strength.
