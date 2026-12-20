# Trapdoorbot head-to-head · Take 2

Fresh held-out seed; unchanged main 4ebe50d8f67f0077cb659eb6a947faf5ab44705d vs branch-native with experimental 0003 rim evaluation, frozen configuration King=750, Material=42, selected on separate tuning seed 20261221. Same compiler and upstream. This is the shallow holdout and not production Elo.

## Outcome

Branch: **53 wins, 3 draws, 4 losses**, 0 invalid. Branch finished with **90.8%** of valid paired points; baseline **9.2%**. Draws count as ½ point. Descriptive 95% bootstrap range across whole opening pairs: 84.2%–96.7%. This fixed-node short test is not an Elo estimate.

| Candidate color | Wins | Draws | Losses | Invalid |
| --- | ---: | ---: | ---: | ---: |
| White | 27 | 1 | 2 | 0 |
| Black | 26 | 2 | 2 | 0 |

Terminal counts: checkmate: 37; king-fell: 20; both-kings-fell: 2; insufficient-material: 1.

## Protocol

30 distinct legal six-ply openings, seed 20261222, paired with colors swapped, identical 4096 nodes per move, 1 thread and 16 MB hash per engine, classical evaluation (NNUE explicitly off), at most 240 plies. Both received the same full UCI move history, no opening-book continuation, separate process per game and common branch rules referee. Unknown moves/timeouts remain invalid and are excluded, never wins. A cap counts as a draw and is labeled. Search cannot be judged by simulated LLM moves; logged UCI replies were replayed in the same rules referee.

- Baseline native SHA-256: `615e4802cca36486ce40fdc94ab9b42351e7d7057677048792498deac7441e2b`
- Candidate native SHA-256: `bd451bf2ab2214ffeedab7dd720736c8513d24cb1f5dabf29b928403c598286b`
- Referee JS SHA-256: `e6ee2f7f309330da6f77476a4d6adfa100bb4f1cdbdf569222f6546121927ba0`
- Candidate Trapdoor King Urgency override: 750
- Candidate Trapdoor Rim Material override: 42

## Paired outcomes

| Opening | Branch White | Branch Black | Branch points / 2 | Start (UCI) |
| --- | --- | --- | --- | --- |
| 1 | L | W | 1 | `b2b3 c7c5 c1a3 d7d5 a3c5 g8f6` |
| 2 | W | W | 2 | `b1c3 b7b6 g2g4 g7g5 a1b1 b8c6` |
| 3 | W | W | 2 | `b2b3 d7d5 c2c3 h7h5 g1f3 e7e6` |
| 4 | W | L | 1 | `g1f3 c7c6 h2h3 g7g5 b1a3 b7b5` |
| 5 | W | W | 2 | `g2g3 c7c6 h2h4 f7f6 f2f3 d7d5` |
| 6 | W | W | 2 | `c2c4 c7c6 d1a4 g8f6 e2e4 e7e5` |
| 7 | D | W | 1.5 | `g2g3 d7d5 b1c3 b7b6 h2h4 d8d7` |
| 8 | W | W | 2 | `b2b3 c7c6 f2f4 a7a5 c2c3 a8a6` |
| 9 | L | W | 1 | `b2b3 b8c6 g2g4 f7f5 f1h3 e8f7` |
| 10 | W | W | 2 | `d2d4 g8f6 a2a3 h7h6 b1c3 f6e4` |
| 11 | W | W | 2 | `b2b3 b8c6 b1a3 c6a5 g2g4 f7f6` |
| 12 | W | W | 2 | `c2c4 b8c6 d1c2 a7a5 b1c3 g8f6` |
| 13 | W | D | 1.5 | `c2c4 b7b6 f2f4 g7g5 b1c3 c8a6` |
| 14 | W | W | 2 | `b2b3 g8f6 c1b2 a7a5 d2d4 d7d6` |
| 15 | W | W | 2 | `b2b3 c7c5 g2g4 b7b5 d2d3 b8a6` |
| 16 | W | D | 1.5 | `g2g3 b8c6 g1f3 g7g6 e2e4 h7h6` |
| 17 | W | W | 2 | `g1f3 d7d5 a2a3 a7a5 f3e5 c8h3` |
| 18 | W | W | 2 | `c2c4 b8c6 d1a4 c6e5 d2d4 h7h6` |
| 19 | W | W | 2 | `b1c3 g7g6 a2a4 f7f6 d2d3 f8g7` |
| 20 | W | W | 2 | `b1c3 e7e6 f2f3 f8b4 f3f4 d8f6` |
| 21 | W | W | 2 | `b1c3 c7c5 g1f3 h7h5 c3e4 g8h6` |
| 22 | W | W | 2 | `e2e4 e7e6 b1c3 f8c5 d1g4 f7f6` |
| 23 | W | W | 2 | `e2e4 d7d6 c2c3 b8d7 d1b3 a8b8` |
| 24 | W | W | 2 | `e2e4 g7g6 f1d3 g8h6 b1c3 h6f5` |
| 25 | W | W | 2 | `b2b3 d7d6 h2h4 b8a6 f2f3 c8f5` |
| 26 | W | W | 2 | `c2c4 b7b6 c4c5 e7e5 b2b3 g8f6` |
| 27 | W | W | 2 | `c2c4 e7e6 f2f3 a7a5 d1b3 g8f6` |
| 28 | W | L | 1 | `e2e4 g7g6 h2h4 c7c6 f1e2 h7h6` |
| 29 | W | W | 2 | `b2b3 e7e5 e2e3 b8c6 b1c3 f8d6` |
| 30 | W | W | 2 | `g2g3 d7d6 e2e3 e7e6 h2h3 d8e7` |

### Replay

Open `replay.html` locally to step or play all actual games. Each frame is reconstructed from the logged UCI moves. `games.pgn` is annotated with `[Variant "Trapdoor"]`; ordinary PGN programs will not understand the mid-game board change. `games.jsonl` is authoritative and includes the engine side, nodes and depth for every move, and `games.csv` is a spreadsheet-friendly index. No generated win video is kept for a losing or inconclusive take. These records include losses and draws.
