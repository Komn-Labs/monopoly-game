import type { KeyboardEvent } from "react";
import { HOTEL, type Player, type PropertyState, type Tile as TileData } from "@game/shared";
import type { TileEffectKind } from "../game/effects.js";
import type { Heading } from "../game/policeVan.js";
import { tilePlacement } from "./layout.js";
import { HotelIcon, HouseIcon } from "./BuildingIcons.js";
import { PoliceVan } from "./PoliceVan.js";
import { RobberIcon } from "./RobberIcon.js";
import { PlayerToken } from "./PlayerToken.js";
import { TileGlyph } from "./TileIcons.js";
import { useLook, useSetColors } from "../themes/ThemeRoot.js";
import { propertyStatus, tileCaption, tileIcon } from "./theme.js";

interface TileProps {
  tile: TileData;
  /** Players standing on this tile. */
  players: Player[];
  /** False when the pieces are drawn over the board instead (Pieces.tsx). */
  showTokens?: boolean;
  currentPlayerId?: string;
  /** The player who owns this tile, if anyone. */
  owner?: Player;
  /** Its buildings and mortgage, for ownable tiles. */
  property?: PropertyState;
  /** When given, the tile works as a button. */
  onClick?: (tileIndex: number) => void;
  /** The police van, when it is on this tile. */
  van?: { heading: Heading; carrying?: Player };
  /** Its colour set was just completed: it shines once. */
  newSet?: boolean;
  /** Something that just happened here; a new id starts its animation again. */
  effect?: { id: number; how: TileEffectKind };
}

export function Tile({ tile, players, showTokens = true, currentPlayerId, owner, property, onClick, van, newSet = false, effect }: TileProps) {
  const look = useLook();
  const setColors = useSetColors();
  const { row, col, side } = tilePlacement(tile.index);
  const icon = tileIcon(tile);
  const mortgaged = property?.mortgaged ?? false;
  const caption = mortgaged ? "Mortgaged" : tileCaption(tile);
  const buildings = property?.buildings ?? 0;
  const built = effect?.how === "built" ? effect : undefined;
  const status = owner ? propertyStatus(property) : null;
  const label = jailLabel(tile, players) ?? (owner ? `${tile.name}, owned by ${owner.name}${status ? `, ${status}` : ""}` : tile.name);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClick?.(tile.index);
    }
  };
  const button = onClick
    ? { role: "button", tabIndex: 0, "aria-label": label, onClick: () => onClick(tile.index), onKeyDown }
    : {};
  const tokens = (list: Player[]) =>
    (showTokens ? list : []).map((p) => (
      <PlayerToken
        key={p.id}
        color={p.color}
        name={p.name}
        className={`token ${p.id === currentPlayerId ? "token--current" : ""}`}
      />
    ));

  return (
    <div
      className={`tile tile--${side} tile--${tile.type} ${onClick ? "tile--clickable" : ""} ${mortgaged ? "tile--mortgaged" : ""} ${newSet ? "tile--new-set" : ""}`}
      style={{ gridRow: row, gridColumn: col }}
      title={label}
      // Money paid into the Holiday pot flies here.
      {...button}
    >
      {tile.type === "jail" ? (
        // Prisoners sit behind bars in the cell; visitors stand outside it.
        <div className="jail">
          <div className="jail__cell">
            <div className="jail__inmates">{tokens(players.filter((p) => p.inJail))}</div>
            <span className="jail__bars" aria-hidden />
            <span className="jail__name">Jail</span>
          </div>
          <span className="jail__visiting">Just visiting</span>
          <div className="jail__visitors">{tokens(players.filter((p) => !p.inJail))}</div>
        </div>
      ) : (
        <>
          {tile.type === "property" && (
            <div className={`tile__strip tile__strip--${tile.group}`} style={{ background: setColors[tile.group] }}>
              {buildings >= HOTEL ? (
                <HotelIcon key={built?.id} className={`tile__hotel ${built ? "building--new" : ""}`} />
              ) : (
                Array.from({ length: buildings }, (_, i) => {
                  // The house just built is the last one: it drops in.
                  const isNew = built !== undefined && i === buildings - 1;
                  return <HouseIcon key={isNew ? `new${built.id}` : i} className={`tile__house ${isNew ? "building--new" : ""}`} />;
                })
              )}
            </div>
          )}
          <div className="tile__body">
            {/* A theme with icons has one for every tile, the places too. */}
            {tile.type === "goToJail" && !look ? <RobberIcon /> : (icon || look) && <TileGlyph tile={tile} className="tile__icon" />}
            <span className="tile__name">{tile.name}</span>
            {caption && <span className={`tile__caption ${mortgaged ? "tile__caption--mortgaged" : ""}`}>{caption}</span>}
          </div>
          {showTokens && players.length > 0 && <div className="tile__tokens">{tokens(players)}</div>}
        </>
      )}
      {owner && <span className="tile__owner" style={{ background: owner.color }} aria-hidden />}
      {owner && look && <PlayerToken color={owner.color} className="tile__coin" />}
      {effect && <span key={effect.id} className={`tile__effect tile__effect--${effect.how}`} aria-hidden />}
      {van && <PoliceVan heading={van.heading} carrying={van.carrying} />}
    </div>
  );
}

/** "Jail: Red in jail, Blue just visiting", or null for other tiles and an empty jail. */
function jailLabel(tile: TileData, players: Player[]): string | null {
  if (tile.type !== "jail" || players.length === 0) return null;
  const inside = players.filter((p) => p.inJail).map((p) => `${p.name} in jail`);
  const visiting = players.filter((p) => !p.inJail).map((p) => `${p.name} just visiting`);
  return `${tile.name}: ${[...inside, ...visiting].join(", ")}`;
}
