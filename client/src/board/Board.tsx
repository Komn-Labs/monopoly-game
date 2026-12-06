import type { ReactNode } from "react";
import { BOARD, type GameState, type Player } from "@game/shared";
import { Tile } from "./Tile.js";

interface BoardProps {
  players: Player[];
  /** Whose turn it is: that player's piece is highlighted. */
  currentPlayerId?: string;
  /** Who owns each tile; owned tiles get a band in the owner's colour. */
  properties?: GameState["properties"];
  /** Makes tiles clickable (and focusable), e.g. to show their details. */
  onTileClick?: (tileIndex: number) => void;
  /** Content for the middle of the board (dice, log, actions…). */
  children?: ReactNode;
}

export function Board({ players, currentPlayerId, properties, onTileClick, children }: BoardProps) {
  return (
    <div className="board">
      {BOARD.map((tile) => {
        const ownerId = properties?.[tile.index]?.owner;
        return (
          <Tile
            key={tile.index}
            tile={tile}
            players={players.filter((p) => !p.bankrupt && p.position === tile.index)}
            currentPlayerId={currentPlayerId}
            owner={ownerId ? players.find((p) => p.id === ownerId) : undefined}
            onClick={onTileClick}
          />
        );
      })}
      <div className="board__center">{children}</div>
    </div>
  );
}
