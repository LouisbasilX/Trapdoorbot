import type { EngineWeights } from '../engine/engine';
import { runExperiment, type ExperimentConfig } from '../engine/selfplay';

self.onmessage = (event: MessageEvent<ExperimentConfig & { weights: EngineWeights }>) => {
  try {
    for (const progress of runExperiment(event.data.weights, event.data)) self.postMessage(progress);
  } catch (error) {
    self.postMessage({ stage: 'error', error: error instanceof Error ? error.message : String(error) });
  }
};
