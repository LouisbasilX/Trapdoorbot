// npm run test compiles the core; no weights are written by this smoke run.
const {runExperiment}=require('../build/core/selfplay');
const {DEFAULT_WEIGHTS}=require('../build/core/engine');
const seed=20261220;
for(const trial of runExperiment(DEFAULT_WEIGHTS, {seed,pairs:2,maxPly:64,depth:1})) {
  console.log(JSON.stringify(trial));
}
