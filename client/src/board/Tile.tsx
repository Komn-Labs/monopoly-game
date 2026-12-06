import type { KeyboardEvent } from "react";
import type { Player, Tile as TileData } from "@game/shared";
import { tilePlacement } from "./layout.js";
import { GROUP_COLORS, tileCaption, tileIcon } from "./theme.js";

interface TileProps {
  tile: TileData;
  /** Players standing on this tile. */
  players: Player[];
  currentPlayerId?: string;
  /** The player who owns this tile, if anyone. */
  owner?: Player;
  /** When given, the tile works as a button. */
  onClick?: (tileIndex: number) => void;
}

export function Tile({ tile, players, currentPlayerId, owner, onClick }: TileProps) {
  const { row, col, side } = tilePlacement(tile.index);
  const icon = tileIcon(tile);
  const caption = tileCaption(tile);
  const label = owner ? `${tile.name}, owned by ${owner.name}` : tile.name;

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
      className={`tile tile--${side} tile--${tile.type} ${onClick ? "tile--clickable" : ""}`}
      style={{ gridRow: row, gridColumn: col }}
      title={label}
      {...button}
    >
      {tile.type === "property" && (
        <div className="tile__strip" style={{ background: GROUP_COLORS[tile.group] }} />
      )}
      <div className="tile__body">
        {icon && <span className="tile__icon">{icon}</span>}
        <span className="tile__name">{tile.name}</span>
        {caption && <span className="tile__caption">{caption}</span>}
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
