'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_WEIGHTS, type EngineWeights } from '../../engine/engine';
import type { Trial } from '../../engine/selfplay';
import { loadWeights, resetWeights, saveWeights } from '../../lib/engineStorage';

export default function LabPage() {
  const workerRef = useRef<Worker | null>(null);
  const [pairs, setPairs] = useState(24);
  const [seed, setSeed] = useState(20261220);
  const [running, setRunning] = useState(false);
  const [weights, setWeights] = useState<EngineWeights>({ ...DEFAULT_WEIGHTS });
  const [progress, setProgress] = useState<Trial | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setWeights(loadWeights());
    return () => workerRef.current?.terminate();
  }, []);

  function stop() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
  }

  function start() {
    stop();
    const worker = new Worker(new URL('../../workers/selfplay.worker.ts', import.meta.url));
    workerRef.current = worker;
    setRunning(true);
    setMessage('');
    setProgress(null);
    worker.onmessage = (event: MessageEvent<Trial | { stage: 'error'; error: string }>) => {
      if (workerRef.current !== worker) return;
      const trial = event.data;
      if (trial.stage === 'error') {
        setMessage(trial.error);
        stop();
        return;
      }
      setProgress(trial);
      if (trial.stage === 'done') {
        setMessage(trial.promoted ? 'Candidate passed the experimental gate. You can save it for Adaptive play.'
          : 'Candidate not promoted. The current playable weights are unchanged.');
        stop();
      }
    };
    worker.onerror = () => { setMessage('The training worker could not start.'); stop(); };
    worker.postMessage({ pairs, seed, weights });
  }

  function save() {
    if (running || progress?.stage !== 'done' || !progress.promoted) return;
    if (saveWeights(progress.candidate)) {
      setWeights(progress.candidate);
      setProgress(null);
      setMessage('Saved. Select Adaptive on the Play page.');
    } else setMessage('This browser did not allow local storage.');
  }

  function reset() {
    try {
      resetWeights();
      setWeights({ ...DEFAULT_WEIGHTS });
      setProgress(null);
      setMessage('Default Adaptive weights restored.');
    } catch { setMessage('This browser did not allow local storage.'); }
  }

  const tallies = progress && progress.stage !== 'training' ? progress.score : null;
  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">T</span>Trapdoorbot</div>
        <nav className="nav"><Link href="/">Play</Link><Link className="active" href="/lab">Self-play lab</Link></nav>
      </header>
      <p className="eyebrow">Adaptive engine · Bounded self-play</p>
      <h1>Train against a frozen baseline.</h1>
      <p className="muted">The worker tries small piece-value changes, then tests a candidate against the current playable weights from fresh, seeded openings, once as each color.</p>
      <div className="lab-grid">
        <section className="panel lab-card">
          <h2>Experiment</h2>
          <div className="control">
            <label htmlFor="pairs">Evaluation openings (two games each)</label>
            <select id="pairs" value={pairs} disabled={running} onChange={(e) => setPairs(Number(e.target.value))}>
              <option value={2}>2 pairs · smoke test, cannot promote</option>
              <option value={24}>24 pairs</option>
              <option value={48}>48 pairs</option>
            </select>
          </div>
          <div className="control">
            <label htmlFor="seed">Seed</label>
            <input id="seed" type="number" min={0} max={4294967295} value={seed} disabled={running}
              onChange={(e) => setSeed(Math.max(0, Math.min(4294967295, Math.trunc(Number(e.target.value) || 0))))} />
          </div>
          <div className="actions">
            <button className="button primary" type="button" onClick={start} disabled={running}>Run self-play</button>
            <button className="button danger" type="button" onClick={() => { stop(); setMessage('Stopped; no candidate saved.'); }} disabled={!running}>Stop</button>
            <button className="button" type="button" onClick={save} disabled={running || progress?.stage !== 'done' || !progress.promoted}>Save approved weights</button>
            <button className="button" type="button" onClick={reset} disabled={running}>Reset weights</button>
          </div>
          <p className="muted" aria-live="polite">
            {progress ? `${progress.stage} · ${progress.completed}/${progress.target} pairs · seed ${progress.seed}` : 'No completed pair yet.'}
          </p>
          <p className="muted" role="status">{message}</p>
          <div className="metrics">
            {(['wins', 'draws', 'losses', 'truncated'] as const).map((name) => (
              <div key={name} className="metric"><span>{name}</span><strong>{tallies?.[name] ?? '—'}</strong></div>
            ))}
          </div>
          {tallies && <p className="muted">Conservative lower score bound: {Math.round(progress!.lowerBound * 100)}%.</p>}
        </section>
        <section className="panel lab-card">
          <h2>Active vs. candidate weights</h2>
          <div className="weights">
            {Object.entries(weights).map(([piece, value]) => (
              <div className="weight" key={piece}>
                <span>{piece}</span>
                <strong>{value.toFixed(0)}{progress && ` → ${progress.candidate[piece as keyof EngineWeights].toFixed(0)}`}</strong>
              </div>
            ))}
          </div>
          <p className="notice">Approved weights affect only Adaptive mode in this browser, not Fairy-Stockfish or its NNUE. A promotion gate rejects incomplete games and requires at least 24 pairs and a conservative lower score bound above 50%. This is not an Elo estimate.</p>
        </section>
      </div>
    </main>
  );
}
