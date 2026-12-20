'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadWeights } from '../lib/engineStorage';
import ChessBoard from '../components/ChessBoard';
import MoveBook from '../components/MoveBook';
import {
  TrapdoorGame,
  type Color,
  type PromotionPiece,
  type Square,
} from '../engine/trapdoorRules';

export default function PlayPage() {
  const [game, setGame] = useState(() => new TrapdoorGame());
  const gameRef = useRef(game);
  const workerRef = useRef<Worker | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<PromotionPiece>('q');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [thinking, setThinking] = useState(false);
  const [revision, setRevision] = useState(0);

  const [engineMode, setEngineMode] = useState<'stockfish' | 'adaptive'>('stockfish');
  const [engineError, setEngineError] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelEngine() {
    workerRef.current?.terminate();
    workerRef.current = null;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  useEffect(() => () => cancelEngine(), []);

  const targets = useMemo(() => {
    if (!selected) return [];
    return game.moves({ square: selected }).map((move) => move.to);
  }, [game, selected, revision]);

  function refresh(next: TrapdoorGame) {
    gameRef.current = next;
    setGame(next);
    setRevision((value) => value + 1);
  }

  function askEngine(mode = engineMode) {
    cancelEngine();
    const current = gameRef.current;
    if (current.isGameOver()) return;
    const worker = new Worker(new URL('../workers/engine.worker.ts', import.meta.url));
    workerRef.current = worker;
    setEngineError('');
    setThinking(true);
    const finish = (move?: string | null, error?: string) => {
      if (workerRef.current !== worker) return;
      cancelEngine(); // invalidate callbacks on reset, side change or timeout
      if (error || !move || !current.move(move)) {
        setEngineError(error || 'The engine did not return a legal move.');
      }
      setSelected(null);
      refresh(current);
      setThinking(false);
    };
    worker.onmessage = (event: MessageEvent<{ move?: string | null; error?: string }>) =>
      finish(event.data.move, event.data.error);
    worker.onerror = () => finish(null, 'The engine worker could not start. Try Adaptive.');
    timerRef.current = setTimeout(() => finish(null, 'The engine timed out. Try again or switch engines.'), 18000);
    worker.postMessage({
      moves: current.historyVerbose().map((move) => move.uci),
      movetime: 300,
      mode,
      weights: mode === 'adaptive' ? loadWeights() : undefined,
    });
  }

  function startGame(color: Color, mode = engineMode) {
    cancelEngine();
    setPlayerColor(color);
    setEngineError('');
    setThinking(false);
    setSelected(null);
    refresh(new TrapdoorGame());
    if (color === 'b') askEngine(mode);
  }

  function onSquareClick(square: Square) {
    if (thinking || game.isGameOver() || game.turn() !== playerColor || game.canRedo) return;
    const piece = game.get(square);
    const targetMove = game
      .moves({ square: selected ?? undefined })
      .find((move) => move.to === square);

    if (selected && targetMove) {
      const move = game.move(
        targetMove.promotion
          ? { from: selected, to: square, promotion }
          : { from: selected, to: square },
      );
      if (move) {
        setSelected(null);
        refresh(game);
        if (!game.isGameOver() && game.turn() !== playerColor) askEngine();
      }
      return;
    }

    if (piece?.color === game.turn()) setSelected(square);
    else setSelected(null);
  }

  function undo() {
    if (thinking) return;
    game.undo();
    setSelected(null);
    refresh(game);
  }

  function forward() {
    if (thinking) return;
    game.redo();
    setSelected(null);
    refresh(game);
  }

  function navigate(index: number) {
    if (thinking) return;
    game.goToPly(index);
    setSelected(null);
    refresh(game);
  }

  const status = game.result?.reason ?? (
    game.canRedo ? 'Reviewing history' : thinking ? 'Engine is thinking…' :
    engineError ? engineError : game.turn() === playerColor ? 'Your move' : 'Engine to move'
  );
  const phase = game.isSwept ? '6x6 phase' : `${game.pliesUntilSweep} plies to the drop`;

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">T</span>
          Trapdoorbot
        </div>
        <nav className="nav">
          <Link className="active" href="/">Play</Link>
          <Link href="/lab">Self-play lab</Link>
        </nav>
      </header>

      <div className="grid">
        <section className="panel board-panel">
          <ChessBoard
            board={game.board()}
            selected={selected}
            targets={targets}
            swept={game.isSwept}
            disabled={thinking || game.isGameOver() || game.turn() !== playerColor || game.canRedo}
            onSquareClick={onSquareClick}
          />
        </section>

        <aside className="panel side">
          <p className="eyebrow">{engineMode === 'stockfish' ? 'Fairy-Stockfish · WebAssembly' : 'Adaptive · Browser heuristic'}</p>
          <h1>Play the trapdoor.</h1>
          <p className="muted">
            Choose your side. The engine searches locally in a Web Worker, so the board stays responsive.
          </p>

          <p className="muted" style={{ marginBottom: 7 }}>
            Play as
          </p>
          <div className="side-choice">
            {(['w', 'b'] as Color[]).map((color) => (
              <button
                key={color}
                type="button"
                className={playerColor === color ? 'active' : ''}
                onClick={() => startGame(color)}
              >
                {color === 'w' ? 'White' : 'Black'}
              </button>
            ))}
          </div>

          <div className="control">
            <label htmlFor="engine">Opponent</label>
            <select id="engine" value={engineMode} onChange={(event) => {
              const mode = event.target.value === 'adaptive' ? 'adaptive' : 'stockfish';
              setEngineMode(mode);
              startGame(playerColor, mode);
            }}>
              <option value="stockfish">Fairy-Stockfish</option>
              <option value="adaptive">Adaptive (Lab weights)</option>
            </select>
          </div>

          <div className="status" role="status">
            <span>{status}</span>
            <strong>{game.turn() === 'w' ? 'White' : 'Black'}</strong>
          </div>

          <div className="phase">
            <div>
              <span className="muted">Phase</span>
              <strong>{phase}</strong>
            </div>

            <MoveBook
              moves={game.historyFull()}
              currentIndex={game.historyIndex}
              disabled={thinking}
              onNavigate={navigate}
              onBack={undo}
              onForward={forward}
            />
            <div>
              <span className="muted">Ply</span>
              <strong>{game.ply}</strong>
            </div>
          </div>

          <p className="muted" style={{ marginTop: 16 }}>
            Promotion piece
          </p>
          <div className="promotion">
            {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((piece) => (
              <button
                key={piece}
                type="button"
                className={promotion === piece ? 'active' : ''}
                onClick={() => setPromotion(piece)}
              >
                {piece.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="actions">
            <button className="button primary" type="button" onClick={() => startGame(playerColor)}>
              New game
            </button>
            {game.turn() !== playerColor && !game.isGameOver() && !game.canRedo && !thinking &&
              <button className="button" type="button" onClick={() => askEngine()}>Request engine move</button>}
          </div>

          <div className="notice">
            {engineMode === 'stockfish'
              ? 'Patched Fairy-Stockfish WASM. Training does not modify this opponent.'
              : 'This opponent uses the approved browser heuristic weights saved in the Self-play lab.'}
          </div>
        </aside>
      </div>
    </main>
  );
}
