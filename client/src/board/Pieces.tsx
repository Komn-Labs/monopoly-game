import type { Player } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";
import { tokenNameFor } from "./PlayerToken.js";
import { BARS_AREA, placePieces } from "./standing.js";

/**
 * The players' figures, standing over the tiles (a theme that has figures).
 * One layer over the whole board, so a piece glides from tile to tile and may
 * stand taller than its tile.
 */
export function Pieces({ players, currentPlayerId }: { players: Player[]; currentPlayerId?: string }) {
  const look = useLook();
  if (!look) return null;
  const pieces = placePieces(players, currentPlayerId);
  const share = (value: number) => `${value.toFixed(3)}%`;
  return (
    <div className="pieces">
      {pieces.map(({ player, current, left, top, width, z }) => {
        const token = tokenNameFor(player.color);
        return (
          <span
            key={player.id}
            className={`piece ${current ? "piece--current" : ""}`}
            style={{ left: share(left), top: share(top), width: share(width), zIndex: z }}
          >
            <span className="piece__ring" aria-hidden />
            <img src={look.figure(token)} alt={`${player.name}, the ${token}`} draggable={false} />
          </span>
        );
      })}
      {pieces.some((piece) => piece.inCell) && (
        <span
          className="pieces__bars"
          aria-hidden
          style={{ left: share(BARS_AREA.left), top: share(BARS_AREA.top), width: share(BARS_AREA.width), height: share(BARS_AREA.height) }}
        />
      )}
    </div>
  );
}
