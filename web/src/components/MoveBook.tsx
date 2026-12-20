import type { TrapdoorMove } from '../engine/trapdoorRules';

interface MoveBookProps {
  moves: TrapdoorMove[];
  currentIndex: number;
  disabled: boolean;
  onNavigate: (index: number) => void;
  onBack: () => void;
  onForward: () => void;
}

export default function MoveBook({
  moves,
  currentIndex,
  disabled,
  onNavigate,
  onBack,
  onForward,
}: MoveBookProps) {
  const rows = [];
  for (let index = 0; index < moves.length; index += 2) {
    rows.push({
      number: Math.floor(index / 2) + 1,
      white: moves[index],
      black: moves[index + 1],
      whiteIndex: index + 1,
      blackIndex: index + 2,
    });
  }

  return (
    <section className="move-book">
      <div className="move-book-header">
        <div>
          <p className="eyebrow">Move book</p>
          <span className="muted">{moves.length} moves</span>
        </div>
        <div className="history-controls">
          <button type="button" onClick={onBack} disabled={disabled || currentIndex === 0} aria-label="Previous move">
            ←
          </button>
          <button
            type="button"
            onClick={onForward}
            disabled={disabled || currentIndex === moves.length}
            aria-label="Next move"
          >
            →
          </button>
        </div>
      </div>

      <div className="move-book-list">
        {rows.length === 0 ? (
          <p className="muted">Your moves will appear here.</p>
        ) : (
          rows.map((row) => (
            <div className="move-row" key={row.number}>
              <span className="move-number">{row.number}.</span>
              <button
                type="button"
                className={currentIndex === row.whiteIndex ? 'current' : ''}
                onClick={() => onNavigate(row.whiteIndex)}
                disabled={disabled}
              >
                {row.white?.san ?? ''}
              </button>
              <button
                type="button"
                className={currentIndex === row.blackIndex ? 'current' : ''}
                onClick={() => onNavigate(row.blackIndex)}
                disabled={disabled || !row.black}
              >
                {row.black?.san ?? ''}
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
