import type { KeyboardEvent } from "react";
import { HOTEL, type Player, type PropertyState, type ThemeWords, type Tile as TileData } from "@game/shared";
import type { TileEffectKind } from "../game/effects.js";
import type { VanPicture } from "../game/policeVan.js";
import { tilePlacement } from "./layout.js";
import { HotelIcon, HouseIcon } from "./BuildingIcons.js";
import { PoliceVan } from "./PoliceVan.js";
import { TileGlyph } from "./TileIcons.js";
import { useSetColors } from "../themes/ThemeRoot.js";
import { propertyStatus, tileCaption } from "./theme.js";

interface TileProps {
  tile: TileData;
  /** What the game's theme calls things. */
  words: ThemeWords;
  /** Players standing on this tile (their pieces are drawn over the board, Pieces.tsx): only for its label. */
  players: Player[];
  /** The player who owns this tile, if anyone. */
  owner?: Player;
  /** Its buildings and mortgage, for ownable tiles. */
  property?: PropertyState;
  /** When given, the tile works as a button. */
  onClick?: (tileIndex: number) => void;
  /** The police van, when it is on this tile. */
  van?: { picture: VanPicture; carrying?: Player };
  /** Its colour set was just completed: it shines once. */
  newSet?: boolean;
  /** Something that just happened here; a new id starts its animation again. */
  effect?: { id: number; how: TileEffectKind };
}

export function Tile({ tile, words, players, owner, property, onClick, van, newSet = false, effect }: TileProps) {
  const setColors = useSetColors();
  const { row, col, side } = tilePlacement(tile.index);
  const mortgaged = property?.mortgaged ?? false;
  const caption = mortgaged ? "Mortgaged" : tileCaption(tile, words);
  const name = words.tiles[tile.index]!;
  const buildings = property?.buildings ?? 0;
  const built = effect?.how === "built" ? effect : undefined;
  const status = owner ? propertyStatus(property, words) : null;
  const label = jailLabel(tile, words, players) ?? (owner ? `${name}, owned by ${owner.name}${status ? `, ${status}` : ""}` : name);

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
      className={`tile tile--${side} tile--${tile.type} ${onClick ? "tile--clickable" : ""} ${mortgaged ? "tile--mortgaged" : ""} ${newSet ? "tile--new-set" : ""}`}
      style={{ gridRow: row, gridColumn: col }}
      title={label}
      // The long press on a phone finds the tile it is on by this (useBoardZoom.ts).
      data-tile={tile.index}
      // Money paid into the Holiday pot flies here.
      {...button}
    >
      {tile.type === "jail" ? (
        // Prisoners stand behind bars in the cell; visitors outside it (Pieces.tsx).
        <div className="jail">
          <div className="jail__cell">
            <span className="jail__bars" aria-hidden />
            <span className="jail__name">{name}</span>
          </div>
          <span className="jail__visiting">Just visiting</span>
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
            {/* Every tile has an icon, the places too. */}
            <TileGlyph tile={tile} className="tile__icon" />
            <span className="tile__name">{name}</span>
            {caption && <span className={`tile__caption ${mortgaged ? "tile__caption--mortgaged" : ""}`}>{caption}</span>}
          </div>
        </>
      )}
      {owner && <span className="tile__owner" style={{ background: owner.color }} aria-hidden />}
      {effect && <span key={effect.id} className={`tile__effect tile__effect--${effect.how}`} aria-hidden />}
      {van && <PoliceVan picture={van.picture} carrying={van.carrying} />}
    </div>
  );
}

/** "Jail: Red in jail, Blue just visiting", or null for other tiles and an empty jail. */
function jailLabel(tile: TileData, words: ThemeWords, players: Player[]): string | null {
  if (tile.type !== "jail" || players.length === 0) return null;
  const inside = players.filter((p) => p.inJail).map((p) => `${p.name} in ${words.jail.place}`);
  const visiting = players.filter((p) => !p.inJail).map((p) => `${p.name} just visiting`);
  return `${words.tiles[tile.index]}: ${[...inside, ...visiting].join(", ")}`;
}
