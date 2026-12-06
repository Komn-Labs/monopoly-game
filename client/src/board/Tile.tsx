import type { KeyboardEvent } from "react";
import { HOTEL, type Player, type PropertyState, type Tile as TileData } from "@game/shared";
import { JailIcon } from "./JailIcon.js";
import { tilePlacement } from "./layout.js";
import { GROUP_COLORS, propertyStatus, tileCaption, tileIcon } from "./theme.js";

interface TileProps {
  tile: TileData;
  /** Players standing on this tile. */
  players: Player[];
  currentPlayerId?: string;
  /** The player who owns this tile, if anyone. */
  owner?: Player;
  /** Its buildings and mortgage, for ownable tiles. */
  property?: PropertyState;
  /** When given, the tile works as a button. */
  onClick?: (tileIndex: number) => void;
}

export function Tile({ tile, players, currentPlayerId, owner, property, onClick }: TileProps) {
  const { row, col, side } = tilePlacement(tile.index);
  const icon = tileIcon(tile);
  const mortgaged = property?.mortgaged ?? false;
  const caption = mortgaged ? "Mortgaged" : tileCaption(tile);
  const buildings = property?.buildings ?? 0;
  const status = owner ? propertyStatus(property) : null;
  const label = owner ? `${tile.name}, owned by ${owner.name}${status ? `, ${status}` : ""}` : tile.name;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClick?.(tile.index);
    }
  };
  const button = onClick
    ? { role: "button", tabIndex: 0, "aria-label": label, onClick: () => onClick(tile.index), onKeyDown }
    : {};

  return (
    <div
      className={`tile tile--${side} tile--${tile.type} ${onClick ? "tile--clickable" : ""} ${mortgaged ? "tile--mortgaged" : ""}`}
      style={{ gridRow: row, gridColumn: col }}
      title={label}
      {...button}
    >
      {tile.type === "property" && (
        <div className="tile__strip" style={{ background: GROUP_COLORS[tile.group] }}>
          {buildings >= HOTEL ? (
            <span className="tile__hotel" aria-hidden />
          ) : (
            Array.from({ length: buildings }, (_, i) => <span key={i} className="tile__house" aria-hidden />)
          )}
        </div>
      )}
      <div className="tile__body">
        {tile.type === "jail" ? <JailIcon /> : icon && <span className="tile__icon">{icon}</span>}
        <span className="tile__name">{tile.name}</span>
        {caption && <span className={`tile__caption ${mortgaged ? "tile__caption--mortgaged" : ""}`}>{caption}</span>}
      </div>
      {owner && <span className="tile__owner" style={{ background: owner.color }} aria-hidden />}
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
