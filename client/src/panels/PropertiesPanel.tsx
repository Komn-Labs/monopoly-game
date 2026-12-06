import type { CSSProperties } from "react";
import { BOARD, HOTEL, type GameState, type Player } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { tileIcon } from "../board/theme.js";
import { manageGroups, type ManageGroup, type ManageRow } from "../dialogs/manageInfo.js";
import { setKey } from "../game/fullSets.js";

interface PropertiesPanelProps {
  /** What the players see now. */
  view: GameState;
  /** Whose turn it is: their properties are listed. */
  player: Player;
  /** Events are playing: no "can build" marks until they finish. */
  busy: boolean;
  /** Sets just completed ("orange:p2"): they shine once, with a word about building. */
  newSets: Set<string>;
  /** Opens the tile's details, where it is built on, sold or mortgaged. */
  onTileClick: (tileIndex: number) => void;
}

/**
 * The current player's properties as small cards, each set side by side in
 * board order (stations and utilities last), with what stands on each. A
 * click opens the tile's details with its build, sell and mortgage buttons.
 */
export function PropertiesPanel({ view, player, busy, newSets, onTileClick }: PropertiesPanelProps) {
  const groups = manageGroups(view, player.id);
  const isNew = (group: ManageGroup) => group.group !== null && newSets.has(setKey(group.group, player.id));

  return (
    <section className="props" aria-labelledby="props-title">
      <h2 className="props__title" id="props-title">
        <span className="turn__dot" style={{ background: player.color }} aria-hidden />
        {player.name}’s properties
      </h2>
      {groups.length === 0 ? (
        <p className="props__empty">No properties yet. Land on one for sale to buy it.</p>
      ) : (
        <>
          <p className="props__help">Click one to build, sell or mortgage.</p>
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
                        color={group.color}
                        canBuild={!busy && row.buttons.some((b) => b.action.type === "build" && b.enabled)}
                        onClick={() => onTileClick(row.tileIndex)}
                      />
                    </li>
                  ))}
                </ul>
                {isNew(group) && (
                  <p className="props__new-set" role="status">
                    🎉 Full set! You can build houses now: click a property.
                  </p>
                )}
              </li>
            ))}
          </ul>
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
  const icon = color ? null : tileIcon(tile);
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
      <span className="deed__foot" aria-hidden>
        {row.mortgaged ? (
          <span className="deed__mortgaged">Mortgaged</span>
        ) : row.buildings >= HOTEL ? (
          <HotelIcon className="deed__hotel" />
        ) : (
          Array.from({ length: row.buildings }, (_, i) => <HouseIcon key={i} className="deed__house" />)
        )}
      </span>
      {canBuild && (
        <span className="deed__can-build" aria-hidden>
          +<HouseIcon className="deed__house" />
        </span>
      )}
    </button>
  );
}
