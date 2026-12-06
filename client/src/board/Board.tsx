import type { ReactNode } from "react";
import { BOARD, type Player } from "@game/shared";
import { Tile } from "./Tile.js";

interface BoardProps {
  players: Player[];
  /** Whose turn it is: that player's piece is highlighted. */
  currentPlayerId?: string;
  /** Content for the middle of the board (dice, log, actions…). */
  children?: ReactNode;
}

export function Board({ players, currentPlayerId, children }: BoardProps) {
  return (
    <div className="board">
      {BOARD.map((tile) => (
        <Tile
          key={tile.index}
          tile={tile}
          players={players.filter((p) => !p.bankrupt && p.position === tile.index)}
          currentPlayerId={currentPlayerId}
        />
      ))}
      <div className="board__center">{children}</div>
    </div>
  );
}
