// D1 forbids SQLite POWER. Elo ratings are integer and K=32, so the correctly
// rounded delta partitions integer rating differences into only 33 ranges.
// Emitting those thresholds keeps the settlement calculation inside the same
// transaction and gives the standard Elo result for all possible differences.
const K=32;
const scoreFor={w:1,b:0,draw:.5};
export function eloDelta(difference,outcome) {
  const raw=K*(scoreFor[outcome]-1/(1+Math.pow(10,difference/400)));
  return Math.sign(raw)*Math.floor(Math.abs(raw)+.5)||0;
}
export function eloThresholds(outcome,difference='(b.rating-w.rating)') {
  const ranges=[];
  let last=eloDelta(-4000,outcome);
  for (let i=-3999;i<=4000;i++) {
    const next=eloDelta(i,outcome);
    if(next!==last){ranges.push([i-1,last]);last=next;}
  }
  if(ranges.length!==32)throw new Error('Unexpected Elo threshold count');
  // At the two extremes the sigmoid is monotone and already rounded to
  // the theoretical limiting integer. No thresholds can lie outside this range.
  if(eloDelta(-4000,outcome)!==(K*(scoreFor[outcome]-1)) ||
      eloDelta(4000,outcome)!==(K*scoreFor[outcome]))throw new Error('Incomplete Elo limits');
  return 'CASE\n'+ranges.map(([le,d])=>'          WHEN '+difference+'<='+le+' THEN '+d).join('\n')+
    '\n          ELSE '+last+'\n        END';
}
export function eloResultSql(winner) {
  return 'CASE '+winner+"\n      WHEN 'w' THEN "+eloThresholds('w')+
    "\n      WHEN 'b' THEN "+eloThresholds('b')+"\n      ELSE "+eloThresholds('draw')+'\n    END';
}

