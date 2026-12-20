import type { CSSProperties } from "react";
import { BOARD, HOTEL, type GameState, type Player } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { TileGlyph } from "../board/TileIcons.js";
import { manageGroups, type ManageGroup, type ManageRow } from "../dialogs/manageInfo.js";
import { setKey } from "../game/fullSets.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { useLook, useSetColors } from "../themes/ThemeRoot.js";

interface PropertiesPanelProps {
  /** What the players see now. */
  view: GameState;
  /** Whose turn it is: their properties are listed. */
  player: Player;
  /** This screen's own player: "Your properties". */
  isMe?: boolean;
  /** This screen plays `player`: the cards can be built on, sold or mortgaged here. */
  mine?: boolean;
  /** Events are playing: no "can build" marks until they finish. */
  busy: boolean;
  /** Sets just completed ("orange:p2"): their cards shine once. */
  newSets: Set<string>;
  /** Opens the tile's details, where it is built on, sold or mortgaged. */
  onTileClick: (tileIndex: number) => void;
}

/**
 * The current player's properties as small cards, each set side by side in
 * board order (stations and utilities last), with what stands on each. A
 * click opens the tile's details with its build, sell and mortgage buttons.
 */
export function PropertiesPanel({ view, player, isMe = false, mine = true, busy, newSets, onTileClick }: PropertiesPanelProps) {
  const groups = manageGroups(view, player.id);
  // A theme with pictures puts the whole sets first and the rest together under them; General lists them in board order.
  const look = useLook();
  const setColors = useSetColors();
  const whole = look ? groups.filter((group) => group.complete) : groups;
  const others = look ? groups.filter((group) => !group.complete) : [];
  const isNew = (group: ManageGroup) => group.group !== null && newSets.has(setKey(group.group, player.id));

  const sets = (list: ManageGroup[], className: string) => (
    <ul className={className}>
      {list.map((group) => (
        <li
          key={group.title}
          className={["props__set", group.complete && "props__set--full", isNew(group) && "props__set--new"]
            .filter(Boolean)
            .join(" ")}
        >
          <ul className="props__cards">
            {group.rows.map((row) => (
              <li key={row.tileIndex}>
                <PropertyCard
                  row={row}
                  color={group.group ? setColors[group.group] : group.color}
                  canBuild={mine && !busy && row.buttons.some((b) => b.action.type === "build" && b.enabled)}
                  onClick={() => onTileClick(row.tileIndex)}
                />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="props" aria-labelledby="props-title">
      <h2 className="props__title" id="props-title">
        <PlayerToken color={player.color} className="turn__dot" />
        {isMe ? "Your" : `${player.name}’s`} properties
      </h2>
      {groups.length === 0 ? (
        <p className="props__empty">{mine ? "No properties yet. Land on one for sale to buy it." : "No properties yet."}</p>
      ) : (
        <>
          <p className="props__help">{mine ? "Click one to build, sell or mortgage." : "Click one to see its details."}</p>
          <div className="props__scroll">
            {whole.length > 0 && sets(whole, "props__sets")}
            {whole.length > 0 && others.length > 0 && <h3 className="props__more">Other properties</h3>}
            {others.length > 0 && sets(others, "props__sets props__sets--loose")}
          </div>
        </>
      )}
    </section>
  );
}

interface PropertyCardProps {
  row: ManageRow;
  color: string | null;
  canBuild: boolean;
  onClick: () => void;
}

/** A small card: the set's colour (or the tile's icon), its name and its buildings. */
function PropertyCard({ row, color, canBuild, onClick }: PropertyCardProps) {
  const tile = BOARD[row.tileIndex]!;
  const look = useLook();
  const icon = color ? null : <TileGlyph tile={tile} />;
  const label = `${row.name}: ${row.status}${canBuild ? ", you can build here" : ""}`;
  return (
    <button
      type="button"
      className={`deed ${row.mortgaged ? "deed--mortgaged" : ""}`}
      style={color ? ({ "--group-color": color } as CSSProperties) : undefined}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <span className="deed__band" aria-hidden>
        {icon}
      </span>
      <span className="deed__name">{row.name}</span>
      {/* Only a card with something on it grows a line for it. */}
      {(row.mortgaged || row.buildings > 0) && (
        <span className="deed__foot" aria-hidden>
          {row.mortgaged ? (
            <span className="deed__mortgaged">Mortgaged</span>
          ) : row.buildings >= HOTEL ? (
            <HotelIcon className="deed__hotel" />
          ) : (
            Array.from({ length: row.buildings }, (_, i) => <HouseIcon key={i} className="deed__house" />)
          )}
        </span>
      )}
      {canBuild && (
        <span className="deed__can-build" aria-hidden>
          {look ? "Build" : <>+<HouseIcon className="deed__house" /></>}
        </span>
      )}
    </button>
  );
}
