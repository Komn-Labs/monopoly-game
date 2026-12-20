import { useEffect } from "react";
import { BOARD, CARDS, DECK_NAMES, getPlayer, type GameState } from "@game/shared";
import { TileGlyph } from "../board/TileIcons.js";
import { useLook } from "../themes/ThemeRoot.js";
import type { DrawnCard } from "../game/usePlayback.js";
import { actsAs, type Viewer } from "../game/viewer.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { PictureCard } from "./PictureCard.js";

interface CardPopupProps {
  card: DrawnCard;
  view: GameState;
  /** How long until the game continues by itself, for the countdown bar. */
  autoMs: number;
  /** Which player this screen plays. The others see the card too, but it leaves their keyboard alone. */
  me: Viewer;
  onDismiss: () => void;
  /** False while another dialog is open on top, so Escape closes only that one. */
  escapeCloses?: boolean;
}

/** The card just drawn. The game waits for OK (or a few seconds) before playing its effect. */
export function CardPopup({ card, view, autoMs, me, onDismiss, escapeCloses = true }: CardPopupProps) {
  useEffect(() => {
    if (!escapeCloses) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss, escapeCloses]);

  const look = useLook();
  const player = getPlayer(view, card.playerId);
  const text = CARDS[card.deck][card.cardId]?.text ?? "";
  const deckName = DECK_NAMES[card.deck];
  const deckTile = BOARD.find((tile) => tile.type === card.deck);
  const icon = deckTile ? <TileGlyph tile={deckTile} /> : null;

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="card-popup-title" aria-describedby="card-popup-text">
        {player && (
          <p className="dialog__lead">
            <PlayerToken color={player.color} className="turn__dot" />
            <span>
              <strong>{player.name}</strong> drew a card
            </span>
          </p>
        )}
        {look && deckTile ? (
          <PictureCard tile={deckTile} name={deckName} titleId="card-popup-title" className="place-card--drawn">
            <p className={`place-card__says ${text.length > 45 ? "place-card__says--long" : ""}`} id="card-popup-text">
              {text}
            </p>
          </PictureCard>
        ) : (
          <div className={`game-card game-card--${card.deck}`}>
            <h2 className="game-card__deck" id="card-popup-title">
              {icon} 
              {deckName}
            </h2>
            <p className="game-card__text" id="card-popup-text">
              {text}
            </p>
          </div>
        )}
        {/* Someone else's card may come while this player types in the chat: with the focus here, a space would close it unread. */}
        <button className="roll-button" style={{ background: player?.color }} autoFocus={actsAs(me, card.playerId)} onClick={onDismiss}>
          OK
        </button>
        <div className="card-timer" aria-hidden>
          <div className="card-timer__bar" style={{ animationDuration: `${autoMs}ms` }} />
        </div>
      </div>
    </div>
  );
}
