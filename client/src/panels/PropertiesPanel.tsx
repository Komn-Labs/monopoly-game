import type { CSSProperties } from "react";
import { BOARD, HOTEL, type GameState, type Player } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { TileGlyph } from "../board/TileIcons.js";
import { manageGroups, type ManageGroup, type ManageRow } from "../dialogs/manageInfo.js";
import { setKey } from "../game/fullSets.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { Look } from "../themes/look.js";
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
 * The current player's properties, each set together in board order (stations
 * and utilities last), with what stands on each: small cards, or a list in a
 * theme with pictures. A
 * click opens the tile's details with its build, sell and mortgage buttons.
 */
export function PropertiesPanel({ view, player, isMe = false, mine = true, busy, newSets, onTileClick }: PropertiesPanelProps) {
  const groups = manageGroups(view, player.id);
  const look = useLook();
  const setColors = useSetColors();
  const isNew = (group: ManageGroup) => group.group !== null && newSets.has(setKey(group.group, player.id));

  const canBuild = (row: ManageRow) => mine && !busy && row.buttons.some((b) => b.action.type === "build" && b.enabled);
  const empty = mine ? "No properties yet. Land on one for sale to buy it." : "No properties yet.";

  // A theme with pictures: one box for each set, with a line for each place in it.
  if (look) {
    const count = groups.reduce((sum, group) => sum + group.rows.length, 0);
    return (
      <section className="holdings" aria-labelledby="props-title">
        <h2 className="holdings__title" id="props-title">
          {look.icon("house", "holdings__home")}
          <span className="holdings__whose">{isMe ? "Your" : `${player.name}’s`} properties</span>
          <span>({count})</span>
        </h2>
        {groups.length === 0 ? (
          <p className="holdings__empty">{empty}</p>
        ) : (
          <ul className="holdings__sets">
            {groups.map((group) => (
              <li
                key={group.title}
                className={["holdings__set", group.complete && "holdings__set--full", isNew(group) && "holdings__set--new"].filter(Boolean).join(" ")}
                style={{ "--group-color": group.group ? setColors[group.group] : kindColor(group) } as CSSProperties}
              >
                <ul className="holdings__rows">
                  {group.rows.map((row) => (
                    <li key={row.tileIndex}>
                      <PropertyRow row={row} look={look} canBuild={canBuild(row)} onClick={() => onTileClick(row.tileIndex)} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const sets = (
    <ul className="props__sets">
      {groups.map((group) => (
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
                  canBuild={canBuild(row)}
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
        <p className="props__empty">{empty}</p>
      ) : (
        <>
          <p className="props__help">{mine ? "Click one to build, sell or mortgage." : "Click one to see its details."}</p>
          <div className="props__scroll">{sets}</div>
        </>
      )}
    </section>
  );
}

/** Stations and utilities have no set's colour: a theme with pictures gives each kind one of its own. */
const kindColor = (group: ManageGroup): string => (BOARD[group.rows[0]!.tileIndex]!.type === "station" ? "#6fdcc0" : "#f2c65c");

/** What a row or card says to a screen reader, and on hover. */
const rowLabel = (row: ManageRow, canBuild: boolean) => `${row.name}: ${row.status}${canBuild ? ", you can build here" : ""}`;

/** One line of a set's box: the place's icon, its name, what stands on it, and the set's colour. */
function PropertyRow({ row, look, canBuild, onClick }: { row: ManageRow; look: Look; canBuild: boolean; onClick: () => void }) {
  const label = rowLabel(row, canBuild);
  return (
    <button type="button" className={`holding ${row.mortgaged ? "holding--mortgaged" : ""}`} aria-label={label} title={label} onClick={onClick}>
      {look.icon(BOARD[row.tileIndex]!, "holding__icon")}
      <span className="holding__name">{row.name}</span>
      {row.mortgaged && <span className="holding__mortgaged">Mortgaged</span>}
      {row.buildings > 0 && (
        <span className="holding__buildings" aria-hidden>
          {row.buildings >= HOTEL ? <HotelIcon className="holding__building" /> : Array.from({ length: row.buildings }, (_, i) => <HouseIcon key={i} className="holding__building" />)}
        </span>
      )}
      {canBuild && <span className="holding__build">Build</span>}
      <span className="holding__dot" aria-hidden />
    </button>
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
  const icon = color ? null : <TileGlyph tile={tile} />;
  const label = rowLabel(row, canBuild);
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
          +<HouseIcon className="deed__house" />
        </span>
      )}
    </button>
  );
}
