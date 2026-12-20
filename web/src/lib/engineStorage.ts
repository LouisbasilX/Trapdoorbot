import { DEFAULT_WEIGHTS, type EngineWeights } from '../engine/engine';

const STORAGE_KEY = 'trapdoorbot-engine-weights';

export function loadWeights(): EngineWeights {
  if (typeof window === 'undefined') return { ...DEFAULT_WEIGHTS };
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...DEFAULT_WEIGHTS };
    return { ...DEFAULT_WEIGHTS, ...JSON.parse(stored) };
  } catch {
    return { ...DEFAULT_WEIGHTS };
  }
}

export function saveWeights(weights: EngineWeights): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(weights));
}

export function resetWeights(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
