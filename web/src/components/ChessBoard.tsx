import { isRimSquare, type PieceOnSquare, type PieceSymbol, type Square } from '../engine/trapdoorRules';

interface PieceProps {
  type: PieceSymbol;
  color: 'w' | 'b';
}

function ChessPiece({ type, color }: PieceProps) {
  return (
    <img
      className={`piece ${color === 'w' ? 'white' : 'black'}`}
      src={`/pieces/${color}${type}.png`}
      alt=""
      draggable={false}
    />
  );
}

interface ChessBoardProps {
  board: (PieceOnSquare | null)[][];
  selected: Square | null;
  targets: Square[];
  swept: boolean;
  disabled: boolean;
  onSquareClick: (square: Square) => void;
}

export default function ChessBoard({
  board,
  selected,
  targets,
  swept,
  disabled,
  onSquareClick,
}: ChessBoardProps) {
  return (
    <div className="board" aria-label="Trapdoor Chess board">
      {board.flatMap((row, rowIndex) =>
        row.map((piece, fileIndex) => {
          const square = `${String.fromCharCode(97 + fileIndex)}${8 - rowIndex}` as Square;
          const light = (rowIndex + fileIndex) % 2 === 0;
          const rim = swept && isRimSquare(square);
          const target = targets.includes(square);
          const classNames = [
            'square',
            light ? 'light' : 'dark',
            rim ? 'rim' : '',
            selected === square ? 'selected' : '',
            target ? 'target' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={square}
              className={classNames}
              type="button"
              disabled={disabled || rim}
              onClick={() => onSquareClick(square)}
              aria-label={piece ? `${piece.color === 'w' ? 'White' : 'Black'} ${piece.type} on ${square}` : square}
            >
              {piece && <ChessPiece type={piece.type} color={piece.color} />}
              {fileIndex === 0 && <span className="coordinate rank">{8 - rowIndex}</span>}
              {rowIndex === 7 && <span className="coordinate file">{String.fromCharCode(97 + fileIndex)}</span>}
            </button>
          );
        }),
      )}
    </div>
  );
}
