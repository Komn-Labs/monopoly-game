import { useEffect, useState } from "react";
import { BOARD, isOwnable, type GameState } from "@game/shared";
import { tileIcon } from "../board/theme.js";
import { TileCard } from "./TileCard.js";
import { tileExplanation, tileFacts } from "./tileInfo.js";

interface TileDetailsProps {
  tileIndex: number;
  /** What the players see now (owners, cash). */
  view: GameState;
  onClose: () => void;
}

/** Everything about one tile: its card, owner and current rent, or what it does. */
export function TileDetails({ tileIndex, view, onClose }: TileDetailsProps) {
  // The tile or chip that opened this, read before Close takes the focus, so
  // closing can put the focus back there.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => {
    onClose();
    opener?.focus?.();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tile = BOARD[tileIndex];
  if (!tile) return null;
  const titleId = "tile-details-title";

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        {isOwnable(tile) ? (
          <>
            <TileCard tile={tile} settings={view.settings} titleId={titleId} />
            <table className="tile-facts">
              <tbody>
                {tileFacts(view, tile).map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>
                      {row.color && <span className="turn__dot" style={{ background: row.color }} aria-hidden />}
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <div className="tile-card">
            <header className="tile-card__head">
              <h2 className="tile-card__name" id={titleId}>
                {tileIcon(tile) && <span aria-hidden>{tileIcon(tile)} </span>}
                {tile.name}
              </h2>
            </header>
            <p className="tile-card__explain">{tileExplanation(tile, view)}</p>
          </div>
        )}

        <button className="secondary-button" autoFocus onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
