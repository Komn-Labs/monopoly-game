import type { CSSProperties } from "react";
import type { GameState, Player } from "@game/shared";
import { manageGroups } from "../dialogs/manageInfo.js";

interface PropertiesPanelProps {
  /** What the players see now. */
  view: GameState;
  /** Whose turn it is: their properties are listed. */
  player: Player;
  /** Events are playing: no "can build" marks until they finish. */
  busy: boolean;
  /** Opens the tile's details, where it is built on, sold or mortgaged. */
  onTileClick: (tileIndex: number) => void;
}

/**
 * The current player's properties, grouped by colour set, with what stands on
 * each. A click opens the tile's details with its build, sell and mortgage buttons.
 */
export function PropertiesPanel({ view, player, busy, onTileClick }: PropertiesPanelProps) {
  const groups = manageGroups(view, player.id);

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
          <ul className="props__groups">
            {groups.map((group) => (
              <li key={group.title} className="props__group">
                <h3 className="props__group-title">
                  {group.color && <span className="props__swatch" style={{ background: group.color }} aria-hidden />}
                  {group.title}
                </h3>
                <ul className="props__rows">
                  {group.rows.map((row) => {
                    const canBuild = !busy && row.buttons.some((b) => b.action.type === "build" && b.enabled);
                    return (
                      <li key={row.tileIndex}>
                        <button
                          type="button"
                          className={`props__row ${row.mortgaged ? "props__row--mortgaged" : ""}`}
                          style={group.color ? ({ "--group-color": group.color } as CSSProperties) : undefined}
                          onClick={() => onTileClick(row.tileIndex)}
                        >
                          <span className="props__name">{row.name}</span>
                          {canBuild && <span className="props__can-build">Can build</span>}
                          <span className="props__status">{row.status}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
