# Trapdoorbot head-to-head · Tuning 240-15

Dedicated tuning suite, NOT held-out evidence; untampered main vs branch classical evaluator with configured rim safety terms.

## Outcome

Branch: **16 wins, 5 draws, 3 losses**, 0 invalid. Branch finished with **77.1%** of valid paired points; baseline **22.9%**. Draws count as ½ point. Descriptive 95% bootstrap range across whole opening pairs: 66.7%–87.5%. This fixed-node short test is not an Elo estimate.

| Candidate color | Wins | Draws | Losses | Invalid |
| --- | ---: | ---: | ---: | ---: |
| White | 6 | 3 | 3 | 0 |
| Black | 10 | 2 | 0 | 0 |

Terminal counts: checkmate: 11; king-fell: 8; both-kings-fell: 4; threefold-repetition: 1.

## Protocol

12 distinct legal six-ply openings, seed 20261221, paired with colors swapped, identical 4096 nodes per move, 1 thread and 16 MB hash per engine, classical evaluation (NNUE explicitly off), at most 240 plies. Both received the same full UCI move history, no opening-book continuation, separate process per game and common branch rules referee. Unknown moves/timeouts remain invalid and are excluded, never wins. A cap counts as a draw and is labeled. Search cannot be judged by simulated LLM moves; logged UCI replies were replayed in the same rules referee.

- Baseline native SHA-256: `615e4802cca36486ce40fdc94ab9b42351e7d7057677048792498deac7441e2b`
- Candidate native SHA-256: `bd451bf2ab2214ffeedab7dd720736c8513d24cb1f5dabf29b928403c598286b`
- Referee JS SHA-256: `e6ee2f7f309330da6f77476a4d6adfa100bb4f1cdbdf569222f6546121927ba0`
- Candidate Trapdoor King Urgency override: 240
- Candidate Trapdoor Rim Material override: 15

## Paired outcomes

| Opening | Branch White | Branch Black | Branch points / 2 | Start (UCI) |
| --- | --- | --- | --- | --- |
| 1 | W | W | 2 | `b2b3 c7c5 h2h4 b7b5 c1b2 g7g5` |
| 2 | W | W | 2 | `g1f3 c7c6 h1g1 c6c5 g2g4 e7e6` |
| 3 | W | W | 2 | `g2g3 e7e6 c2c4 f8c5 d2d3 c5a3` |
| 4 | D | W | 1.5 | `g1f3 d7d6 f3e5 g7g6 g2g3 a7a6` |
| 5 | W | W | 2 | `d2d4 d7d5 c1h6 b7b6 h2h4 b8a6` |
| 6 | W | D | 1.5 | `g1f3 b7b6 c2c4 h7h6 h2h4 c7c6` |
| 7 | D | W | 1.5 | `g2g3 d7d5 c2c4 d5d4 f1g2 d8d6` |
| 8 | D | W | 1.5 | `e2e4 b8c6 f1d3 d7d6 c2c3 f7f5` |
| 9 | L | W | 1 | `g1f3 d7d5 g2g3 g7g5 h2h4 e7e5` |
| 10 | L | W | 1 | `d2d4 c7c6 a2a4 a7a5 g1h3 b8a6` |
| 11 | W | D | 1.5 | `b1c3 b7b6 e2e4 c7c6 a2a3 a7a5` |
| 12 | L | W | 1 | `g2g3 d7d5 f2f3 c7c6 e2e3 d8b6` |

### Replay

Open `replay.html` locally to step or play all actual games. Each frame is reconstructed from the logged UCI moves. `games.pgn` is annotated with `[Variant "Trapdoor"]`; ordinary PGN programs will not understand the mid-game board change. `games.jsonl` is authoritative and includes the engine side, nodes and depth for every move, and `games.csv` is a spreadsheet-friendly index. No generated win video is kept for a losing or inconclusive take. These records include losses and draws.
