import type { Player, Tile as TileData } from "@game/shared";
import { tilePlacement } from "./layout.js";
import { GROUP_COLORS, tileCaption, tileIcon } from "./theme.js";

interface TileProps {
  tile: TileData;
  /** Players standing on this tile. */
  players: Player[];
  currentPlayerId?: string;
}

export function Tile({ tile, players, currentPlayerId }: TileProps) {
  const { row, col, side } = tilePlacement(tile.index);
  const icon = tileIcon(tile);
  const caption = tileCaption(tile);

  return (
    <div
      className={`tile tile--${side} tile--${tile.type}`}
      style={{ gridRow: row, gridColumn: col }}
      title={tile.name}
    >
      {tile.type === "property" && (
        <div className="tile__strip" style={{ background: GROUP_COLORS[tile.group] }} />
      )}
      <div className="tile__body">
        {icon && <span className="tile__icon">{icon}</span>}
        <span className="tile__name">{tile.name}</span>
        {caption && <span className="tile__caption">{caption}</span>}
      </div>
      {players.length > 0 && (
        <div className="tile__tokens">
          {players.map((p) => (
            <span
              key={p.id}
              className={`token ${p.id === currentPlayerId ? "token--current" : ""}`}
              style={{ background: p.color }}
              title={p.name}
            />
          ))}
        </div>
      )}
    </div>
  );
}
