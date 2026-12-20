'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_WEIGHTS,
  type EngineWeights,
} from '../../engine/engine';
import {
  loadWeights,
  resetWeights,
  saveWeights,
} from '../../lib/engineStorage';

interface Progress {
  completed: number;
  target: number;
  whiteWins: number;
  blackWins: number;
  draws: number;
  averagePly: number;
  weights: EngineWeights;
}

export default function LabPage() {
  const workerRef = useRef<Worker | null>(null);
  const [target, setTarget] = useState(1000000);
  const [running, setRunning] = useState(false);
  const [weights, setWeights] = useState<EngineWeights>({ ...DEFAULT_WEIGHTS });
  const [progress, setProgress] = useState<Progress | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setWeights(loadWeights());
    return () => workerRef.current?.terminate();
  }, []);

  function start() {
    workerRef.current?.terminate();
    const worker = new Worker(new URL('../../workers/selfplay.worker.ts', import.meta.url));
    workerRef.current = worker;
    setRunning(true);
    setSaved(false);
    setProgress(null);
    worker.onmessage = (event: MessageEvent<Progress & { type: 'progress' | 'done' }>) => {
      setProgress(event.data);
      setWeights(event.data.weights);
      if (event.data.type === 'done') setRunning(false);
    };
    worker.postMessage({ target, weights });
  }

  function stop() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
  }

  function save() {
    if (!progress) return;
    saveWeights(progress.weights);
    setSaved(true);
  }

  function reset() {
    resetWeights();
    setWeights({ ...DEFAULT_WEIGHTS });
    setSaved(false);
  }

  const percent = progress ? (progress.completed / progress.target) * 100 : 0;

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">T</span>
          Trapdoorbot
        </div>
        <nav className="nav">
          <Link href="/">Play</Link>
          <Link className="active" href="/lab">Self-play lab</Link>
        </nav>
      </header>

      <p className="eyebrow">Training environment · phase 1</p>
      <h1>Run millions of games in your browser.</h1>
      <p className="muted" style={{ maxWidth: 760 }}>
        The worker runs randomized self-play and updates adaptive piece values from captures.
        Save the learned weights to use them in the play view.
      </p>

      <div className="lab-grid">
        <section className="panel lab-card">
          <h2>Experiment</h2>
          <div className="control">
            <label htmlFor="target">Target games</label>
            <select
              id="target"
              value={target}
              disabled={running}
              onChange={(event) => setTarget(Number(event.target.value))}
            >
              <option value={100000}>100,000 games</option>
              <option value={1000000}>1 million games</option>
              <option value={5000000}>5 million games</option>
            </select>
          </div>

          <div className="actions">
            <button className="button primary" type="button" onClick={start} disabled={running}>
              {running ? 'Running...' : 'Run self-play'}
            </button>
            <button className="button danger" type="button" onClick={stop} disabled={!running}>
              Stop
            </button>
            <button className="button" type="button" onClick={save} disabled={!progress || running}>
              {saved ? 'Saved' : 'Save learned weights'}
            </button>
            <button className="button" type="button" onClick={reset} disabled={running}>
              Reset weights
            </button>
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="progress">
              <div style={{ width: `${percent}%` }} />
            </div>
            <p className="muted" style={{ marginTop: 8 }}>
              {progress
                ? `${progress.completed.toLocaleString()} / ${progress.target.toLocaleString()} games`
                : 'No run yet'}
            </p>
          </div>

          <div className="metrics">
            <div className="metric">
              <span>White wins</span>
              <strong>{progress?.whiteWins.toLocaleString() ?? '—'}</strong>
            </div>
            <div className="metric">
              <span>Black wins</span>
              <strong>{progress?.blackWins.toLocaleString() ?? '—'}</strong>
            </div>
            <div className="metric">
              <span>Draws</span>
              <strong>{progress?.draws.toLocaleString() ?? '—'}</strong>
            </div>
            <div className="metric">
              <span>Average ply</span>
              <strong>{progress ? progress.averagePly.toFixed(1) : '—'}</strong>
            </div>
          </div>
        </section>

        <section className="panel lab-card">
          <h2>Adaptive weights</h2>
          <p className="muted">
            These values are used by the browser engine. They are not a neural network or a 2500 Elo
            claim.
          </p>
          <div className="weights">
            {Object.entries(weights).map(([piece, value]) => (
              <div className="weight" key={piece}>
                <span>{piece}</span>
                <strong>{value.toFixed(1)}</strong>
              </div>
            ))}
          </div>
          <div className="notice">
            For the 2500+ target, the next phase is to compile the patched Fairy-Stockfish UCI engine
            to WASM and replace this adaptive heuristic.
          </div>
        </section>
      </div>
    </main>
  );
}
