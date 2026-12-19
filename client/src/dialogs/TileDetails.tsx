import { useEffect, useState } from "react";
import { BOARD, isOwnable, type GameAction, type GameState, type PlayerId, type TileActionType } from "@game/shared";
import { TileGlyph } from "../board/TileIcons.js";
import { manageRow, type ManageButton } from "./manageInfo.js";
import { PictureCard } from "./PictureCard.js";
import { TileCard } from "./TileCard.js";
import { useLook } from "../themes/ThemeRoot.js";
import { currentRentRow, tileExplanation, tileFacts } from "./tileInfo.js";
import { PlayerToken } from "../board/PlayerToken.js";

/** Emoji, so they show in every browser's font (arrows like ⇩ don't). */
const CONTROL_ICONS: Record<TileActionType, string> = {
  build: "🏠",
  sellBuilding: "💰",
  mortgage: "🏦",
  unmortgage: "🔑",
};

const controlIcon = (button: ManageButton) =>
  button.action.type === "build" && button.label.startsWith("Build hotel") ? "🏨" : CONTROL_ICONS[button.action.type];

interface TileDetailsProps {
  tileIndex: number;
  /** What the players see now (owners, cash). */
  view: GameState;
  onClose: () => void;
  /** Whose turn it is: on their own tiles they get build, sell and mortgage buttons. */
  actingPlayerId?: PlayerId;
  /** Events are playing: the buttons wait. */
  busy?: boolean;
  onAct?: (action: GameAction) => void;
}

/** Everything about one tile: its card, owner and current rent, or what it does. */
export function TileDetails({ tileIndex, view, onClose, actingPlayerId, busy = false, onAct }: TileDetailsProps) {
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

  const look = useLook();
  const tile = BOARD[tileIndex];
  if (!tile) return null;
  const titleId = "tile-details-title";
  // The current player's own tile: what they can do with it, from the engine.
  const controls = actingPlayerId && onAct ? manageRow(view, actingPlayerId, tileIndex) : null;

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div
        className="dialog dialog--tile"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        {isOwnable(tile) ? (
          <>
            <TileCard tile={tile} settings={view.settings} titleId={titleId} currentRow={currentRentRow(view, tile)} mortgaged={view.properties[tile.index]?.mortgaged} />
            <table className="tile-facts">
              <tbody>
                {tileFacts(view, tile).map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>
                      {row.color && <PlayerToken color={row.color} className="turn__dot" />}
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {controls && onAct && (
              <div className="tile-controls" role="group" aria-label={`Manage ${tile.name}`}>
                <div className="tile-controls__buttons">
                  {controls.buttons.map((button) => (
                    <button
                      key={button.action.type}
                      className={`tile-controls__button tile-controls__button--${button.action.type}`}
                      disabled={busy || !button.enabled}
                      title={button.reason ?? undefined}
                      onClick={() => onAct(button.action)}
                    >
                      <span aria-hidden className="tile-controls__icon">
                        {controlIcon(button)}
                      </span>
                      {button.label}
                    </button>
                  ))}
                </div>
                {controls.hint && <p className="tile-controls__hint">{controls.hint}</p>}
              </div>
            )}
          </>
        ) : look ? (
          <PictureCard tile={tile} titleId={titleId}>
            <p className="place-card__says place-card__says--long">{tileExplanation(tile, view)}</p>
          </PictureCard>
        ) : (
          <div className="tile-card">
            <header className="tile-card__head">
              <h2 className="tile-card__name" id={titleId}>
                <TileGlyph tile={tile} />{" "}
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
