import { DEFAULT_WEIGHTS, sanitizeWeights, type EngineWeights } from '../engine/engine';

const STORAGE_KEY = 'trapdoorbot-approved-heuristic-v1';

export function loadWeights(): EngineWeights {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? sanitizeWeights(JSON.parse(stored)) : { ...DEFAULT_WEIGHTS };
  } catch {
    return { ...DEFAULT_WEIGHTS };
  }
}

export function saveWeights(weights: EngineWeights): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeWeights(weights)));
    return true;
  } catch {
    return false;
  }
}

export function resetWeights(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
