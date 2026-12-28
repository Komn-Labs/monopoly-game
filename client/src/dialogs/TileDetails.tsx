import { useEffect, useState } from "react";
import { BOARD, getPlayer, isOwnable, tileName, type GameAction, type GameState, type PlayerId } from "@game/shared";
import { manageRow } from "./manageInfo.js";
import { CardClose, CardPlayer } from "./CardCorner.js";
import { PictureCard } from "./PictureCard.js";
import { PlaceCard } from "./PlaceCard.js";
import { TaxCard } from "./TaxCard.js";
import { useLook } from "../themes/ThemeRoot.js";
import { useTouchScreen, usePhoneLayout } from "../game/usePhoneLayout.js";
import { useBackToClose } from "../game/useBackToClose.js";
import { currentRentRow, tileExplanation, tileFacts } from "./tileInfo.js";

/** What each icon is called under it on a phone, where pointing at it to read its tip isn't possible (13.2). */
const ACTION_WORDS: Record<string, string> = { build: "Build", sellBuilding: "Sell", mortgage: "Mortgage", unmortgage: "Redeem" };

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

  useBackToClose(close);
  const look = useLook();
  // On a phone the icons wear their names, so the card is taller at the foot.
  const narrow = usePhoneLayout();
  // Fingers need the taller foot on a tablet too (13.6).
  const phone = useTouchScreen() || narrow;
  const tile = BOARD[tileIndex];
  if (!tile) return null;
  const name = tileName(view, tileIndex);
  const titleId = "tile-details-title";
  // The current player's own tile: what they can do with it, from the engine.
  const controls = actingPlayerId && onAct ? manageRow(view, actingPlayerId, tileIndex) : null;

  // One card, with its owner, Close and what they can do with it on the card itself.
  const property = view.properties[tile.index];
  const owner = property?.owner ? getPlayer(view, property.owner) : undefined;
  const ownable = isOwnable(tile);
  const note = ownable && !property?.mortgaged ? tileFacts(view, tile).find((row) => row.label === "Rent now")?.value : undefined;
  const top = (
    <>
      {ownable ? <CardPlayer look={look} player={owner}>For sale</CardPlayer> : <span />}
      <CardClose onClose={close} />
      {note && <p className="dialog__reason">Rent now: {note}</p>}
    </>
  );
  return (
    <div className="dialog-backdrop" onClick={close}>
      <div className="dialog dialog--card" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        {ownable ? (
          <PlaceCard
            tile={tile}
            settings={view.settings}
            titleId={titleId}
            currentRow={currentRentRow(view, tile)}
            mortgaged={property?.mortgaged ?? false}
            top={top}
            footHeight={phone ? 108 : 72}
            foot={
              controls &&
              onAct && (
                <div className="card-actions" role="group" aria-label={`Manage ${name}`}>
                  {controls.buttons.map((button) => {
                    const off = busy || !button.enabled;
                    return (
                      <button
                        key={button.action.type}
                        type="button"
                        className={`card-action card-action--${button.action.type}`}
                        // Not `disabled`, so it can still say why when pointed at or reached with the keyboard.
                        aria-disabled={off}
                        aria-label={button.reason ? `${button.label}: ${button.reason}` : button.label}
                        data-tip={button.reason ?? button.label}
                        onClick={(event) => {
                          // A phone has no pointer to hover with: a tap shows the tip too (iPhones don't focus a tapped button).
                          event.currentTarget.focus();
                          if (!off) onAct(button.action);
                        }}
                      >
                        {look.icon(button.action.type)}
                        {controls.buttons.length === 1 && button.label}
                        {controls.buttons.length > 1 && <span className="card-action__word">{ACTION_WORDS[button.action.type]}</span>}
                      </button>
                    );
                  })}
                </div>
              )
            }
          />
        ) : tile.type === "tax" && tile.percent !== undefined ? (
          <TaxCard name={name} titleId={titleId} top={top}>
            <p>{tileExplanation(tile, view)}</p>
          </TaxCard>
        ) : (
          <PictureCard tile={tile} name={name} titleId={titleId} top={top}>
            <p className="place-card__says place-card__says--long">{tileExplanation(tile, view)}</p>
          </PictureCard>
        )}
      </div>
    </div>
  );
}
