/**
 * trapdoorRules.ts
 *
 * Trapdoor Chess rules layer on top of chess.js (v1.x).
 *
 *  - Plies 0-23  : ordinary 8x8 chess.
 *  - After ply 24: the rim (a/h files, ranks 1/8) is swept away. Pieces on it are deleted.
 *                  A king on the rim loses (both kings on the rim = draw).
 *                  Castling is gone for good.
 *  - Ply 24+     : 6x6 board (b2..g7). White promotes on rank 7, Black on rank 2.
 *
 * Why this is more than a thin wrapper
 * ------------------------------------
 * chess.js only knows the 8x8 board, so after the sweep it still believes the (empty) rim
 * squares exist. Consequences that this class corrects:
 *   1. Moves onto the rim must be filtered out of the legal-move list.
 *   2. chess.js `isCheckmate()` / `isStalemate()` are WRONG on the 6x6 (a king "escaping" to
 *      the rim counts as a legal move for chess.js). We compute both ourselves from the
 *      filtered move list.
 *   3. chess.js promotes on ranks 8/1 only, so promotion on ranks 7/2 is synthesised here.
 *   4. A deleted king cannot be represented in chess.js (it needs exactly one king per side),
 *      so on a king fall we freeze chess.js and keep the position as a FEN string ourselves.
 *      The game is over at that point, so chess.js is never asked anything more.
 *
 * Design decisions worth knowing about
 * ------------------------------------
 *  - If Black's 12th move itself checkmates / stalemates / etc., the game ends there, before the sweep.
 *  - A pawn already standing on its promotion rank (White on 7, Black on 2) when the rim drops
 *    cannot move forward and is not auto-promoted ("dead pawn"). It is ignored for
 *    insufficient-material purposes. Change `applySweep` if you prefer another house rule.
 *  - En-passant rights survive the sweep unless the target square is on the rim.
 *  - The 50-move rule is included (chess.js halfmove clock; reset to 0 by the sweep).
 *  - Move lists carry SAN *without* +/# (cheap and always correct); the SAN stored in
 *    history() has the correct suffix.
 */

import { Chess, type Move as ChessMove } from 'chess.js';

/* ------------------------------------------------------------------ */
/* Types & constants                                                   */
/* ------------------------------------------------------------------ */

export type Color = 'w' | 'b';
export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export interface PieceOnSquare {
  type: PieceSymbol;
  color: Color;
  square: Square;
}

export interface TrapdoorMove {
  color: Color;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PromotionPiece;
  /** chess.js flags (n,b,e,c,p,k,q); 'p' is added for 6x6 promotions. */
  flags: string;
  san: string;
  uci: string;
}

export type GameStatus =
  | 'ongoing'
  | 'checkmate'
  | 'stalemate'
  | 'king-fell'
  | 'both-kings-fell'
  | 'insufficient-material'
  | 'threefold-repetition'
  | 'fifty-move-rule';

export interface GameResult {
  status: Exclude<GameStatus, 'ongoing'>;
  /** null for draws */
  winner: Color | null;
  reason: string;
}

export type MoveInput = string | { from: string; to: string; promotion?: string };

/** The sweep happens when `ply` reaches this value (i.e. right after Black's 12th move). */
export const SWEEP_PLY = 24;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

/* ------------------------------------------------------------------ */
/* Pure helpers (exported: handy for UI and the engine)                */
/* ------------------------------------------------------------------ */

/** True for any square on the a/h files or ranks 1/8. */
export function isRimSquare(sq: string): boolean {
  const f = sq.charCodeAt(0) - 97;
  const r = sq.charCodeAt(1) - 49;
  return f <= 0 || f >= 7 || r <= 0 || r >= 7;
}

/** True for the 36 squares that survive the sweep. */
export function isPlayableSquare(sq: string): boolean {
  return /^[b-g][2-7]$/.test(sq);
}

/** Rank character on which `color` pawns promote once the board is 6x6. */
export function promotionRankChar(color: Color): '7' | '2' {
  return color === 'w' ? '7' : '2';
}

const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const colorName = (c: Color): string => (c === 'w' ? 'White' : 'Black');
const stripSuffix = (san: string): string => san.replace(/[+#]+$/, '');

type Grid = (PieceOnSquare | null)[][]; // grid[0] is rank 8, grid[7] is rank 1

function expandPlacement(placement: string): Grid {
  return placement.split('/').map((row, i) => {
    const rank = 8 - i;
    const out: (PieceOnSquare | null)[] = [];
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        for (let k = 0; k < Number(ch); k++) out.push(null);
      } else {
        out.push({
          type: ch.toLowerCase() as PieceSymbol,
          color: ch === ch.toUpperCase() ? 'w' : 'b',
          square: `${FILES[out.length]}${rank}` as Square,
        });
      }
    }
    return out;
  });
}

function compressPlacement(grid: Grid): string {
  return grid
    .map((row) => {
      let s = '';
      let empty = 0;
      for (const p of row) {
        if (!p) {
          empty++;
          continue;
        }
        if (empty) {
          s += empty;
          empty = 0;
        }
        s += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      return empty ? s + empty : s;
    })
    .join('/');
}

function plyFromFen(fen: string): number {
  const t = fen.split(' ');
  const full = Math.max(1, parseInt(t[5] ?? '1', 10) || 1);
  return (full - 1) * 2 + (t[1] === 'b' ? 1 : 0);
}

/** Build a chess.js instance, or null if the FEN is not acceptable (e.g. missing king). */
function makeChess(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    // Last resort: a stale en-passant field is the only plausible cause after the sweep.
    const t = fen.split(' ');
    if (t.length === 6 && t[3] !== '-') {
      t[3] = '-';
      try {
        return new Chess(t.join(' '));
      } catch {
        /* fall through */
      }
    }
    return null;
  }
}

function toMove(m: ChessMove): TrapdoorMove {
  return {
    color: m.color,
    from: m.from as Square,
    to: m.to as Square,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion as PromotionPiece | undefined,
    flags: m.flags,
    san: stripSuffix(m.san),
    uci: m.from + m.to + (m.promotion ?? ''),
  };
}

/* ------------------------------------------------------------------ */
/* TrapdoorGame                                                        */
/* ------------------------------------------------------------------ */

interface Snapshot {
  fen: string;
  ply: number;
  swept: boolean;
  key: string;
  result: GameResult | null;
  move: TrapdoorMove | null;
  /** True if chess.js' own history top is exactly this move (so chess.undo() can be used). */
  native: boolean;
}

export class TrapdoorGame {
  private chess!: Chess;
  private currentFen!: string;
  private _ply!: number;
  private _swept!: boolean;
  private _result!: GameResult | null;
  private snapshots!: Snapshot[];
  private redoSnapshots!: Snapshot[];
  private roomPriorCounts: Record<string, number> = {};

  /** @throws if `fen` is not a valid chess.js position. */
  constructor(fen: string = START_FEN) {
    this.load(fen);
  }

  /* ---------------------------- lifecycle --------------------------- */

  /** Load a position. A FEN at ply >= 24 is treated as post-sweep (rim is cleared). */
  load(fen: string = START_FEN): void {
    const chess = new Chess(fen); // throws on invalid FEN, before we touch any state
    this.chess = chess;
    this.currentFen = chess.fen();
    this._ply = plyFromFen(this.currentFen);
    this._swept = false;
    this._result = null;
    this.snapshots = [];
    this.redoSnapshots = [];
    this.roomPriorCounts = {};

    let result: GameResult | null = null;
    if (this._ply >= SWEEP_PLY) result = this.applySweep(this._ply > SWEEP_PLY);

    const snap = this.takeSnapshot(null);
    this.snapshots.push(snap);
    if (!result) result = this.evaluate();
    snap.result = result;
    this._result = result;
  }

  reset(): void {
    this.load(START_FEN);
  }

  /** Independent copy including undo history. */
  clone(): TrapdoorGame {
    const g = new TrapdoorGame();
    g.chess = makeChess(this.currentFen) ?? new Chess(); // placeholder only if a king fell
    g.currentFen = this.currentFen;
    g._ply = this._ply;
    g._swept = this._swept;
    g._result = this._result;
    g.snapshots = this.snapshots.map((s) => ({ ...s, native: false }));
    g.redoSnapshots = this.redoSnapshots.map((s) => ({ ...s, native: false }));
    g.roomPriorCounts = { ...this.roomPriorCounts };
    return g;
  }

  /* ----------------------------- queries ---------------------------- */

  /** Half-moves played since the start of the game (0 = initial position). */
  get ply(): number {
    return this._ply;
  }

  /** Full-move number (1-based). */
  get moveNumber(): number {
    return Math.floor(this._ply / 2) + 1;
  }

  /** True once the rim has dropped (6x6 phase). */
  get isSwept(): boolean {
    return this._swept;
  }

  /** Plies left before the sweep (0 once swept). */
  get pliesUntilSweep(): number {
    return Math.max(0, SWEEP_PLY - this._ply);
  }

  get result(): GameResult | null {
    return this._result;
  }

  get winner(): Color | null {
    return this._result?.winner ?? null;
  }

  isGameOver(): boolean {
    return this._result !== null;
  }

  fen(): string {
    return this.currentFen;
  }

  turn(): Color {
    return this.currentFen.split(' ')[1] as Color;
  }

  /** Is the side to move in check? (Correct on 6x6: rim is empty, so lines are unchanged.) */
  isCheck(): boolean {
    if (this._result && this.kingFell()) return false;
    return this.chess.isCheck();
  }

  /** 8x8 array, row 0 = rank 8. Rim cells are null after the sweep. */
  board(): (PieceOnSquare | null)[][] {
    return expandPlacement(this.currentFen.split(' ')[0]);
  }

  get(square: Square): PieceOnSquare | null {
    const f = square.charCodeAt(0) - 97;
    const r = 8 - (square.charCodeAt(1) - 48);
    return this.board()[r]?.[f] ?? null;
  }

  /** SAN history with correct +/# suffixes. */
  history(): string[] {
    return this.snapshots.slice(1).map((s) => s.move!.san);
  }

  historyVerbose(): TrapdoorMove[] {
    return this.snapshots.slice(1).map((s) => s.move!);
  }

  /** Full move list, including moves available by stepping forward. */
  historyFull(): TrapdoorMove[] {
    return [
      ...this.snapshots.slice(1).map((s) => s.move!),
      ...this.redoSnapshots
        .slice()
        .reverse()
        .map((s) => s.move!),
    ];
  }

  get historyIndex(): number {
    return this.snapshots.length - 1;
  }

  get historyLength(): number {
    return this.snapshots.length - 1 + this.redoSnapshots.length;
  }

  get canUndo(): boolean {
    return this.snapshots.length > 1;
  }

  get canRedo(): boolean {
    return this.redoSnapshots.length > 0;
  }

  /* ----------------------------- moves ------------------------------ */

  /** Legal moves for the side to move ([] when the game is over). */
  moves(opts?: { square?: Square }): TrapdoorMove[] {
    if (this._result) return [];
    return this.generateMoves(opts?.square);
  }

  /**
   * Play a move. Accepts `{from, to, promotion?}`, UCI ("e2e4", "d6d7q") or SAN ("Nf3", "dxe7=Q").
   * Returns the played move, or null if illegal / game over. Never throws for bad input.
   * On the 6x6 a promotion move MUST name its piece (q/r/b/n).
   */
  move(input: MoveInput): TrapdoorMove | null {
    if (this._result) return null;
    // Coordinate inputs only need their originating square. SAN still needs the full list.
    const origin = typeof input === 'string'
      ? /^([a-h][1-8])[a-h][1-8][qrbn]?$/i.exec(input.trim())?.[1]?.toLowerCase()
      : input.from;
    const match = this.findMove(this.generateMoves(origin as Square | undefined), input);
    return match ? this.play(match) : null;
  }

  /** Undo the last move (including a sweep and any king fall). */
  undo(): TrapdoorMove | null {
    if (this.snapshots.length <= 1) return null;
    const popped = this.snapshots.pop()!;
    const prev = this.snapshots[this.snapshots.length - 1];

    let restored = false;
    if (popped.native && this.chess.undo()) {
      // Paranoia check: fall back to a rebuild if chess.js disagrees with our snapshot.
      restored = this.chess.fen() === prev.fen;
    }
    if (!restored) {
      const c = makeChess(prev.fen);
      if (c) this.chess = c; // only null for an (initial) king-fell position; game is over anyway
    }
    this.currentFen = prev.fen;
    this._ply = prev.ply;
    this._swept = prev.swept;
    this._result = prev.result;
    this.redoSnapshots.push(popped);
    return popped.move;
  }

  /** Step forward through previously undone moves. */
  redo(): TrapdoorMove | null {
    const snap = this.redoSnapshots.pop();
    if (!snap) return null;

    const rebuilt = makeChess(snap.fen);
    this.chess = rebuilt ?? new Chess();
    this.currentFen = snap.fen;
    this._ply = snap.ply;
    this._swept = snap.swept;
    this._result = snap.result;
    snap.native = false;
    this.snapshots.push(snap);
    return snap.move;
  }

  /** Move the history cursor to an absolute move index (0 = initial position). */
  goToPly(index: number): void {
    const target = Math.max(0, Math.min(Math.trunc(index), this.historyLength));
    while (this.historyIndex > target) this.undo();
    while (this.historyIndex < target) this.redo();
  }

  /* ---------------------------- internals --------------------------- */

  private kingFell(): boolean {
    return this._result?.status === 'king-fell' || this._result?.status === 'both-kings-fell';
  }

  private positionKey(): string {
    const t = this.currentFen.split(' ');
    return `${this._swept ? 'S' : 'P'}|${t[0]} ${t[1]} ${t[2]} ${t[3]}`;
  }

  private takeSnapshot(move: TrapdoorMove | null): Snapshot {
    return {
      fen: this.currentFen,
      ply: this._ply,
      swept: this._swept,
      key: this.positionKey(),
      result: null,
      move,
      native: false,
    };
  }

  private refreshSnapshot(s: Snapshot): void {
    s.fen = this.currentFen;
    s.swept = this._swept;
    s.key = this.positionKey();
  }

  /**
   * Resume a server-owned ongoing room after its previous position. Keep counts
   * of past position keys so threefold (including castling, EP and sweep phase)
   * is judged by the original rules without replaying prior moves.
   */
  static resumeRoom(fen: string, priorCounts: Record<string, number>): TrapdoorGame {
    const game = new TrapdoorGame(fen);
    game.roomPriorCounts = { ...priorCounts };
    const key = game.positionKey();
    const prior = (game.roomPriorCounts[key] ?? 0) - 1;
    if (prior < 0) throw new Error('Room checkpoint misses current position');
    if (prior === 0) delete game.roomPriorCounts[key];
    else game.roomPriorCounts[key] = prior;
    return game;
  }

  roomPositionCounts(): Record<string, number> {
    const counts = { ...this.roomPriorCounts };
    for (const snap of this.snapshots) counts[snap.key] = (counts[snap.key] ?? 0) + 1;
    return counts;
  }

  private occurrences(key: string): number {
    let n = this.roomPriorCounts[key] ?? 0;
    for (const s of this.snapshots) if (s.key === key) n++;
    return n;
  }

  /** Legal moves with the trapdoor rules applied (no game-over guard). */
  private generateMoves(square?: Square): TrapdoorMove[] {
    const raw = square
      ? this.chess.moves({ verbose: true, square })
      : this.chess.moves({ verbose: true });

    if (!this._swept) return raw.map(toMove);

    const out: TrapdoorMove[] = [];
    for (const m of raw) {
      if (isRimSquare(m.to) || isRimSquare(m.from)) continue; // can't enter/leave the void
      if (m.flags.includes('k') || m.flags.includes('q')) continue; // castling is gone
      const base = toMove(m);
      if (m.piece === 'p' && !m.promotion && m.to[1] === promotionRankChar(m.color)) {
        // chess.js sees a plain pawn move; on the 6x6 this is a promotion.
        for (const p of PROMOTION_PIECES) {
          out.push({
            ...base,
            promotion: p,
            san: `${base.san}=${p.toUpperCase()}`,
            uci: `${base.uci}${p}`,
            flags: base.flags.includes('p') ? base.flags : base.flags + 'p',
          });
        }
      } else {
        out.push(base);
      }
    }
    return out;
  }

  private findMove(legal: TrapdoorMove[], input: MoveInput): TrapdoorMove | null {
    let from: string;
    let to: string;
    let promo: string | null = null;

    if (typeof input === 'string') {
      const text = input.trim();
      const uci = /^([a-h][1-8])([a-h][1-8])([qrbnQRBN])?$/.exec(text);
      if (uci) {
        from = uci[1];
        to = uci[2];
        promo = uci[3] ? uci[3].toLowerCase() : null;
      } else {
        const clean = text.replace(/[+#!?]+$/, '');
        return legal.find((m) => m.san === clean) ?? null;
      }
    } else {
      from = input.from;
      to = input.to;
      promo = input.promotion ? input.promotion.toLowerCase() : null;
    }
    return (
      legal.find((m) => m.from === from && m.to === to && (m.promotion ?? null) === promo) ?? null
    );
  }

  private play(m: TrapdoorMove): TrapdoorMove | null {
    const mover = this.turn();
    // After the sweep every promotion is synthetic (chess.js never sees ranks 7/2 as promotion).
    const synthetic = this._swept && m.promotion !== undefined;

    const played = this.chess.move({
      from: m.from,
      to: m.to,
      promotion: synthetic ? undefined : m.promotion,
    });
    if (!played) return null;

    if (synthetic) {
      // Swap the pawn for the chosen piece by rewriting the FEN chess.js produced.
      const t = played.after.split(' ');
      const grid = expandPlacement(t[0]);
      const rankIdx = 8 - (m.to.charCodeAt(1) - 48);
      const fileIdx = m.to.charCodeAt(0) - 97;
      grid[rankIdx][fileIdx] = { type: m.promotion!, color: mover, square: m.to };
      t[0] = compressPlacement(grid);
      const rebuilt = makeChess(t.join(' '));
      if (!rebuilt) {
        this.chess.undo();
        throw new Error(`TrapdoorGame: could not rebuild position after promotion ${m.uci}`);
      }
      this.chess = rebuilt;
    }

    this._ply += 1;
    this.currentFen = this.chess.fen();

    const record: TrapdoorMove = { ...m, san: stripSuffix(played.san) };
    if (synthetic) record.san += `=${m.promotion!.toUpperCase()}`;

    const snap = this.takeSnapshot(record);
    snap.native = !synthetic;
    this.snapshots.push(snap);
    this.redoSnapshots = [];

    // 1) Judge the position as it stands (this is the pre-sweep position at ply 24).
    let result = this.evaluate();

    // 2) Drop the trapdoor if the game is still alive.
    if (!result && !this._swept && this._ply >= SWEEP_PLY) {
      result = this.applySweep();
      snap.native = false;
      this.refreshSnapshot(snap);
      if (!result) result = this.evaluate();
    }

    if (result?.status === 'checkmate') record.san += '#';
    else if (result?.status !== 'king-fell' && result?.status !== 'both-kings-fell' && this.chess.isCheck()) record.san += '+';
    snap.result = result;
    this._result = result;
    return record;
  }

  /**
   * Delete everything on the rim, disable castling, and report a king fall if there is one.
   * Mutates `currentFen`, `_swept` and (when both kings survive) `chess`.
   */
  private applySweep(preserveClock = false): GameResult | null {
    const t = this.currentFen.split(' '); // placement, turn, castling, ep, halfmove, fullmove
    const grid = expandPlacement(t[0]);
    const fell = { w: false, b: false };

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (r !== 0 && r !== 7 && f !== 0 && f !== 7) continue;
        const p = grid[r][f];
        if (!p) continue;
        if (p.type === 'k') fell[p.color] = true;
        grid[r][f] = null;
      }
    }

    const ep = t[3] !== '-' && !isRimSquare(t[3]) ? t[3] : '-';
    this.currentFen = [compressPlacement(grid), t[1], '-', ep, preserveClock ? t[4] : '0', t[5]].join(' ');
    this._swept = true;

    if (fell.w || fell.b) {
      // chess.js can't hold a kingless position: freeze it. The game is over, so it's never queried.
      if (fell.w && fell.b) {
        return {
          status: 'both-kings-fell',
          winner: null,
          reason: 'Both kings were on the rim when it dropped. Draw.',
        };
      }
      const loser: Color = fell.w ? 'w' : 'b';
      return {
        status: 'king-fell',
        winner: opposite(loser),
        reason: `${colorName(loser)}'s king fell with the rim. ${colorName(opposite(loser))} wins.`,
      };
    }

    const next = makeChess(this.currentFen);
    if (!next) throw new Error(`TrapdoorGame: invalid position after sweep: ${this.currentFen}`);
    this.chess = next;
    this.currentFen = next.fen(); // canonicalise EP after rim pieces disappear
    return null;
  }

  /** Terminal-state detection for the current position. Never called with a missing king. */
  private evaluate(): GameResult | null {
    const turn = this.turn();

    // chess.js can't be trusted for mate/stalemate on the 6x6, so use our filtered list.
    if (this.generateMoves().length === 0) {
      if (this.chess.isCheck()) {
        return {
          status: 'checkmate',
          winner: opposite(turn),
          reason: `Checkmate. ${colorName(opposite(turn))} wins.`,
        };
      }
      return { status: 'stalemate', winner: null, reason: 'Stalemate. Draw.' };
    }
    if (this.hasInsufficientMaterial()) {
      return {
        status: 'insufficient-material',
        winner: null,
        reason: 'Insufficient material to checkmate. Draw.',
      };
    }
    if (this.occurrences(this.positionKey()) >= 3) {
      return {
        status: 'threefold-repetition',
        winner: null,
        reason: 'Threefold repetition. Draw.',
      };
    }
    if (this.chess.isDrawByFiftyMoves()) {
      return { status: 'fifty-move-rule', winner: null, reason: 'Fifty-move rule. Draw.' };
    }
    return null;
  }

  /**
   * Dead-position check: K vs K, K+minor vs K, or only bishops all on one square colour.
   * After the sweep, pawns stuck on their promotion rank count as dead material.
   */
  private hasInsufficientMaterial(): boolean {
    const pieces: PieceOnSquare[] = [];
    for (const row of this.board()) for (const p of row) if (p) pieces.push(p);

    const material = pieces.filter(
      (p) =>
        p.type !== 'k' &&
        !(this._swept && p.type === 'p' && p.square[1] === promotionRankChar(p.color)),
    );

    if (material.some((p) => p.type === 'p' || p.type === 'r' || p.type === 'q')) return false;
    if (material.length <= 1) return true; // bare kings, or a lone minor piece

    if (material.every((p) => p.type === 'b')) {
      const shades = new Set(
        material.map((p) => (p.square.charCodeAt(0) - 97 + (p.square.charCodeAt(1) - 49)) % 2),
      );
      return shades.size === 1;
    }
    return false; // any knight alongside another minor: mate is at least constructible
  }
}
