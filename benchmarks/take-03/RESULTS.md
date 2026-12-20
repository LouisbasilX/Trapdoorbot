# Trapdoorbot head-to-head · Take 3

Fresh replication seed; unchanged main 4ebe50d8f67f0077cb659eb6a947faf5ab44705d vs same frozen experimental 0003 rim evaluation, King=750, Material=42. Search budget raised fourfold to 16,384 nodes on both sides. This is held-out native strength, not a WASM, NNUE or production Elo claim.

## Outcome

Branch: **52 wins, 4 draws, 4 losses**, 0 invalid. Branch finished with **90.0%** of valid paired points; baseline **10.0%**. Draws count as ½ point. Descriptive 95% bootstrap range across whole opening pairs: 82.5%–96.7%. This fixed-node short test is not an Elo estimate.

| Candidate color | Wins | Draws | Losses | Invalid |
| --- | ---: | ---: | ---: | ---: |
| White | 26 | 2 | 2 | 0 |
| Black | 26 | 2 | 2 | 0 |

Terminal counts: king-fell: 18; checkmate: 38; both-kings-fell: 4.

## Protocol

30 distinct legal six-ply openings, seed 20261223, paired with colors swapped, identical 16384 nodes per move, 1 thread and 16 MB hash per engine, classical evaluation (NNUE explicitly off), at most 240 plies. Both received the same full UCI move history, no opening-book continuation, separate process per game and common branch rules referee. Unknown moves/timeouts remain invalid and are excluded, never wins. A cap counts as a draw and is labeled. Search cannot be judged by simulated LLM moves; logged UCI replies were replayed in the same rules referee.

- Baseline native SHA-256: `615e4802cca36486ce40fdc94ab9b42351e7d7057677048792498deac7441e2b`
- Candidate native SHA-256: `bd451bf2ab2214ffeedab7dd720736c8513d24cb1f5dabf29b928403c598286b`
- Referee JS SHA-256: `e6ee2f7f309330da6f77476a4d6adfa100bb4f1cdbdf569222f6546121927ba0`
- Candidate Trapdoor King Urgency override: 750
- Candidate Trapdoor Rim Material override: 42

## Paired outcomes

| Opening | Branch White | Branch Black | Branch points / 2 | Start (UCI) |
| --- | --- | --- | --- | --- |
| 1 | W | W | 2 | `b2b3 c7c5 g2g4 b8c6 f1h3 h7h5` |
| 2 | W | W | 2 | `b2b3 b7b6 f2f4 b6b5 e2e3 c8b7` |
| 3 | W | W | 2 | `g2g3 d7d5 c2c4 b8d7 d2d4 d7b6` |
| 4 | W | W | 2 | `g1f3 e7e5 d2d3 d8f6 c1e3 f8b4` |
| 5 | W | L | 1 | `g2g3 c7c5 d2d3 f7f6 e1d2 h7h5` |
| 6 | W | W | 2 | `c2c4 e7e5 d1a4 e8e7 g2g3 c7c5` |
| 7 | W | L | 1 | `b2b3 b8c6 b1a3 c6d4 e2e4 b7b5` |
| 8 | W | W | 2 | `d2d4 g7g6 e2e4 f8h6 e1e2 f7f6` |
| 9 | L | W | 1 | `g2g3 e7e5 e2e4 d8g5 f1h3 f8b4` |
| 10 | W | W | 2 | `b2b3 g8f6 b1c3 f6d5 a1b1 d5b4` |
| 11 | W | W | 2 | `b1c3 b7b6 b2b4 a7a5 h2h3 a8a6` |
| 12 | W | W | 2 | `d2d4 e7e6 a2a4 g8e7 h2h3 e7d5` |
| 13 | W | W | 2 | `e2e4 d7d6 c2c4 e7e5 g1e2 h7h5` |
| 14 | L | W | 1 | `d2d4 c7c5 h2h4 g7g6 c2c4 d8b6` |
| 15 | D | D | 1 | `c2c4 e7e5 h2h3 d8g5 d1c2 g7g6` |
| 16 | W | W | 2 | `d2d4 b7b6 b1c3 a7a6 g2g4 f7f6` |
| 17 | W | W | 2 | `e2e4 b8c6 f1e2 a7a5 d2d3 e7e6` |
| 18 | W | W | 2 | `g2g3 g8f6 g1h3 g7g6 c2c4 f6g4` |
| 19 | W | W | 2 | `c2c4 b7b6 g2g4 a7a6 f2f4 g7g5` |
| 20 | W | W | 2 | `c2c4 b8c6 g2g3 c6a5 f2f3 b7b5` |
| 21 | W | W | 2 | `g2g3 d7d6 b1a3 d8d7 e2e3 h7h6` |
| 22 | W | W | 2 | `b1c3 e7e6 c3a4 b7b5 f2f4 e6e5` |
| 23 | W | W | 2 | `g1f3 g8f6 h1g1 c7c5 e2e4 c5c4` |
| 24 | D | W | 1.5 | `b1c3 b7b6 g1h3 c7c5 c3a4 e7e5` |
| 25 | W | W | 2 | `b1c3 d7d6 a2a3 c8f5 d2d4 g8f6` |
| 26 | W | W | 2 | `g1f3 g7g6 h2h3 f7f5 d2d3 b7b5` |
| 27 | W | W | 2 | `c2c4 b8c6 b1a3 d7d6 g2g3 c6e5` |
| 28 | W | W | 2 | `g1f3 c7c5 c2c3 b8c6 b1a3 c6d4` |
| 29 | W | W | 2 | `e2e4 g8f6 g1f3 h7h5 e1e2 e7e5` |
| 30 | W | D | 1.5 | `g2g3 g7g6 a2a4 e7e6 a1a2 f8c5` |

### Replay

Open `replay.html` locally to step or play all actual games. Each frame is reconstructed from the logged UCI moves. `games.pgn` is annotated with `[Variant "Trapdoor"]`; ordinary PGN programs will not understand the mid-game board change. `games.jsonl` is authoritative and includes the engine side, nodes and depth for every move, and `games.csv` is a spreadsheet-friendly index. No generated win video is kept for a losing or inconclusive take. These records include losses and draws.
