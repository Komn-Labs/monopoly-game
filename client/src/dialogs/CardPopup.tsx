import { BOARD, cardText, deckName, getPlayer, tileName, type GameState, type Tile } from "@game/shared";
import type { Message } from "../game/playMove.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { PictureCard } from "./PictureCard.js";
import { tileExplanation } from "./tileInfo.js";

interface CardPopupProps {
  card: Message;
  view: GameState;
  /** How long it stays, for the countdown bar. */
  autoMs: number;
}

/** What a message says: who it is about, its name, its words, and the tile whose picture it has. */
function wording(card: Message, view: GameState): { does: string; name: string; text: string; tile: Tile } {
  if (card.kind === "tax") {
    const tile = BOARD[card.tileIndex]!;
    return { does: "has to pay", name: tileName(view, card.tileIndex), text: tileExplanation(tile, view), tile };
  }
  return {
    does: "drew a card",
    name: deckName(view, card.deck),
    text: cardText(view, card.deck, card.cardId),
    // Every deck has its tiles on the board.
    tile: BOARD.find((tile) => tile.type === card.deck)!,
  };
}

/**
 * The card just drawn, or a tax to pay. It has no button: it closes by itself,
 * at the same time for everyone, and then its effect plays. It never takes the
 * keyboard (someone may be writing in the chat), so it is read out as an alert.
 */
export function CardPopup({ card, view, autoMs }: CardPopupProps) {
  const player = getPlayer(view, card.playerId);
  const { does, name, text, tile } = wording(card, view);

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alert">
        {player && (
          <p className="dialog__lead">
            <PlayerToken color={player.color} className="turn__dot" />
            <span>
              <strong>{player.name}</strong> {does}
            </span>
          </p>
        )}
        <PictureCard tile={tile} name={name} className="place-card--drawn">
          <p className={`place-card__says ${text.length > 45 ? "place-card__says--long" : ""}`}>{text}</p>
        </PictureCard>
        <div className="card-timer" aria-hidden>
          <div className="card-timer__bar" style={{ animationDuration: `${autoMs}ms` }} />
        </div>
      </div>
    </div>
  );
}
