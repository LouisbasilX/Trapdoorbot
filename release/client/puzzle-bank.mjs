// Positions are prefixes from the actual engine match replays under /replays.
// expected is a regression result (not trusted by the page; it proves the line again).
const item = (id, type, title, take, match, note, expected, history) => Object.freeze({
  id, goal:type, title, take, match, note,
  expected:Object.freeze(expected.split(' ')),
  history:Object.freeze(history.trim().split(/\s+/)),
});
export const BANK = Object.freeze([
  item('escape-g1','escape','Step off the rim',1,1,
    'The king reaches the inner board before the rim drops. Both d7 and e7 work.',
    'e8d7 e8e7',
    'b2b3 c7c5 c2c4 b7b6 g1h3 h7h5 e2e3 b8c6 c1b2 e7e5 b1c3 d7d6 f1e2 c8h3 g2h3 a8c8 e2h5 g8f6 h5g4 c8c7 e1e2 f6g4 d1c2'),
  item('punish-g3','punish','The last exit',1,3,
    'Ke7 is the only move that keeps your king and drops White’s. Staying on the rim would not win.',
    'e8e7',
    'g2g3 c7c5 f1g2 g8h6 c2c3 g7g5 d2d4 c5d4 g1f3 f7f6 f3d4 e7e5 d4c2 h6f7 b1d2 d7d5 c2e3 c8e6 e1g1 b8c6 d2e4 h7h5 d1d5'),
  item('force-g19','force','No escape for Black',1,19,
    'Nd5 covers e7 and takes the tactical exit options away. Every legal Black reply ends with their king on the rim.',
    'c3d5',
    'g2g3 c7c5 b2b3 d8b6 f2f4 h7h6 b1c3 e7e6 e2e4 b8c6 g1f3 d7d6 f1b5 g8e7 e1g1 c8d7 c1b2 e6e5 g1g2 e5f4 g2f2 e8c8'),
  item('punish-g14','punish','Don’t follow them down',1,14,
    'Move your king to safety first. White’s king on e1 falls regardless of what happens to the other pieces.',
    'e8d7 e8e7',
    'b2b3 b8c6 c2c4 h7h5 g2g3 b7b5 c4b5 c6d4 f1g2 d7d5 e2e3 c8g4 f2f3 d4f3 g1f3 e7e5 d1c2 e5e4 f3d4 d8d6 b1c3 d6g3 h2g3'),
  item('force-g7','force','One move to close the exits',1,7,
    'Black has a reply, but it cannot save the king. The replay shows one of the checked replies.',
    'd3g6 f3e5 f3g5',
    'g1f3 d7d5 b1c3 b8c6 e2e3 f7f6 f1b5 h7h5 d2d4 e7e6 b5c6 b7c6 d1d3 f8b4 a2a3 b4c3 b2c3 g8e7 a1a2 d8d7 e1e2 c8b7'),
  item('mate-g17','mate','The board is smaller than it looks',1,17,
    'It’s checkmate. The shaded perimeter isn’t part of the board: the king can’t use it to escape.',
    'e4f6 e5g5 f2f3',
    'b1c3 g7g6 e2e4 b7b5 g2g4 c8a6 a2a3 b5b4 a3b4 a6f1 e1f1 h7h5 g4h5 h8h5 d2d4 d7d5 f1g2 d5e4 c3e4 c7c6 c2c4 d8d5 d1d3 e8d7 c4d5 c6d5 d3b5 d7e6 b5c6 e6f5 c6d5 e7e5 d5e5 f5g4'),
]);
