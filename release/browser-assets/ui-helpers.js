'use strict';
const TrapdoorUi = (() => {
  /** This UI talks in turns while the referee still counts half-moves internally. */
  function dropCountdown(ply, turn, player, ended=false, swept=false) {
    const title = 'Drops after Black’s 12th move';
    if (swept) return {title:'The rim has dropped',subtitle:'Only the center squares remain.'};
    if (ended) return {title:'Game ended before the drop',subtitle:''};
    if (ply === 23) return {title, subtitle:'Black’s next move drops the rim.'};
    if (ply === 22) return {title, subtitle:'White has one move left. The rim drops after Black replies.'};
    const white = 12 - Math.ceil(ply / 2);
    const black = 12 - Math.floor(ply / 2);
    const phrase = n => n + (n === 1 ? ' move' : ' moves') + ' until the drop';
    if (player === 'w' || player === 'b') {
      const n = player === 'w' ? white : black;
      const other = player === 'w' ? black : white;
      return {title, subtitle: 'You have ' + phrase(n) + (n === other ? '.' : '; ' + (player === 'w' ? 'Black' : 'White') + ' has ' + other + '.')};
    }
    if (white === black) return {title, subtitle: phrase(white) + ' per side.'};
    return {title, subtitle: (turn === 'w' ? 'White has '+white+'. Black has '+phrase(black)+'.' : 'Black has '+phrase(black)+'. White has '+white+'.')};
  }
  return {dropCountdown};
})();
