# Trapdoorbot head-to-head · Take 1

Untouched main 4ebe50d8f67f0077cb659eb6a947faf5ab44705d vs branch native changes through c7a4c4468eafa7f7e6f3e4de52231d93d9f99c94: rim material accounting and search-key distinction by plies to drop. Built out of Fairy-Stockfish 4779441312a5ddfbee5e340ce46a6b95d23cd421 with identical ARCH=x86-64 COMP=gcc. Branch did not beat main; no winner video.

## Outcome

Branch: **21 wins, 12 draws, 27 losses**, 0 invalid. Branch finished with **45.0%** of valid paired points; baseline **55.0%**. Draws count as ½ point. Descriptive 95% bootstrap range across whole opening pairs: 35.0%–55.8%. This fixed-node short test is not an Elo estimate.

| Candidate color | Wins | Draws | Losses | Invalid |
| --- | ---: | ---: | ---: | ---: |
| White | 8 | 8 | 14 | 0 |
| Black | 13 | 4 | 13 | 0 |

Terminal counts: checkmate: 30; both-kings-fell: 11; king-fell: 18; stalemate: 1.

## Protocol

30 distinct legal six-ply openings, seed 20261220, paired with colors swapped, identical 4096 nodes per move, 1 thread and 16 MB hash per engine, classical evaluation (NNUE explicitly off), at most 240 plies. Both received the same full UCI move history, no opening-book continuation, separate process per game and common branch rules referee. Unknown moves/timeouts remain invalid and are excluded, never wins. A cap counts as a draw and is labeled. Search cannot be judged by simulated LLM moves; logged UCI replies were replayed in the same rules referee.

- Baseline native SHA-256: `615e4802cca36486ce40fdc94ab9b42351e7d7057677048792498deac7441e2b`
- Candidate native SHA-256: `981e5d07e6469201fb48ae6ad148d13526e8a15ce8e0a6f90820b575e85a503e`
- Referee JS SHA-256: `e6ee2f7f309330da6f77476a4d6adfa100bb4f1cdbdf569222f6546121927ba0`
- Candidate Trapdoor King Urgency override: none
- Candidate Trapdoor Rim Material override: none

## Paired outcomes

| Opening | Branch White | Branch Black | Branch points / 2 | Start (UCI) |
| --- | --- | --- | --- | --- |
| 1 | W | D | 1.5 | `b2b3 c7c5 c2c4 b7b6 g1h3 h7h5` |
| 2 | L | W | 1 | `g2g3 c7c5 f1g2 g8h6 c2c3 g7g5` |
| 3 | L | W | 1 | `c2c4 e7e6 d1a4 e8e7 a4d1 h7h6` |
| 4 | W | W | 2 | `g1f3 d7d5 b1c3 b8c6 e2e3 f7f6` |
| 5 | L | D | 0.5 | `d2d4 b8c6 h2h4 b7b6 h4h5 f7f6` |
| 6 | L | W | 1 | `g1f3 e7e6 d2d3 d7d6 f3d4 d8e7` |
| 7 | L | W | 1 | `b2b3 b8c6 c2c4 h7h5 g2g3 b7b5` |
| 8 | D | D | 1 | `g1f3 e7e5 f3e5 c7c5 h2h4 c5c4` |
| 9 | W | L | 1 | `b1c3 g7g6 e2e4 b7b5 g2g4 c8a6` |
| 10 | W | W | 2 | `g2g3 c7c5 b2b3 d8b6 f2f4 h7h6` |
| 11 | W | W | 2 | `b1c3 b7b6 f2f4 d7d6 a1b1 e7e6` |
| 12 | L | L | 0 | `b1c3 d7d6 g2g3 e7e5 d2d3 b8c6` |
| 13 | W | W | 2 | `b1c3 d7d5 f2f3 f7f6 b2b4 c8g4` |
| 14 | L | L | 0 | `b1c3 b7b6 a1b1 f7f5 c3d5 g7g6` |
| 15 | L | W | 1 | `b1c3 g7g6 g2g3 f7f5 c3a4 a7a6` |
| 16 | L | L | 0 | `e2e4 b7b6 c2c3 g7g6 b2b3 e7e5` |
| 17 | W | L | 1 | `g1f3 e7e5 b2b3 f8d6 a2a4 d6a3` |
| 18 | L | L | 0 | `e2e4 g8f6 f2f4 h8g8 b2b4 d7d6` |
| 19 | W | L | 1 | `b2b3 e7e5 b1c3 g8h6 a2a3 f8a3` |
| 20 | D | L | 0.5 | `e2e4 g7g6 f1c4 d7d6 f2f3 c8g4` |
| 21 | L | W | 1 | `g2g3 b7b6 f1h3 a7a5 h3g4 c8b7` |
| 22 | D | W | 1.5 | `b2b3 e7e5 c2c3 g7g5 h2h4 g5h4` |
| 23 | L | W | 1 | `g2g3 e7e5 e2e3 d8f6 f1a6 f6d8` |
| 24 | D | L | 0.5 | `d2d4 g8f6 c2c4 g7g5 c1e3 b7b5` |
| 25 | L | W | 1 | `d2d4 c7c5 e2e4 b7b5 g2g3 c8b7` |
| 26 | L | D | 0.5 | `g2g3 d7d5 g3g4 h7h6 g1h3 b8d7` |
| 27 | D | L | 0.5 | `d2d4 d7d6 b1c3 d6d5 f2f3 e7e5` |
| 28 | D | L | 0.5 | `c2c4 g8f6 b1c3 f6g4 e2e3 c7c5` |
| 29 | D | L | 0.5 | `d2d4 b7b6 h2h4 e7e5 b1a3 h7h6` |
| 30 | D | L | 0.5 | `b1c3 d7d6 f2f4 c8g4 f4f5 e8d7` |

### Replay

Open `replay.html` locally to step or play all actual games. Each frame is reconstructed from the logged UCI moves. `games.pgn` is annotated with `[Variant "Trapdoor"]`; ordinary PGN programs will not understand the mid-game board change. `games.jsonl` is authoritative and includes the engine side, nodes and depth for every move, and `games.csv` is a spreadsheet-friendly index. No generated win video is kept for a losing or inconclusive take. These records include losses and draws.
