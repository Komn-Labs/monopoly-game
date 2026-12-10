import type { CSSProperties } from "react";
import { getPlayer, type GameState, type PlayerId, type TradeOffer } from "@game/shared";
import { offerText } from "../dialogs/tradeInfo.js";

interface OffersPanelProps {
  /** What the players see now, so an offer appears and goes in step with playback. */
  view: GameState;
  /** How offers just ended (accepted, declined, cancelled by itself). */
  news: string[];
  onDismissNews: () => void;
  /** Why the buttons wait (events playing, an auction), or null when they work. */
  waitReason: string | null;
  onOpen: (offerId: number) => void;
  /** Whether this screen may withdraw the offer: it plays the player who made it. */
  canWithdraw?: (offer: TradeOffer) => boolean;
  /** Whether the player the offer is made to has it open right now (online). */
  isBeingRead?: (offer: TradeOffer) => boolean;
  onWithdraw: (offerId: number, fromId: PlayerId) => void;
}

/**
 * Beside the board while play goes on: the trade offers waiting for an answer,
 * each opened again here, and the news of offers that just ended.
 */
export function OffersPanel({ view, news, onDismissNews, waitReason, onOpen, canWithdraw = () => true, isBeingRead = () => false, onWithdraw }: OffersPanelProps) {
  if (view.offers.length === 0 && news.length === 0) return null;
  return (
    <section className="offers" aria-labelledby="offers-title">
      <h2 className="offers__title" id="offers-title">
        {view.offers.length > 0 ? "Waiting offers" : "Trade news"}
      </h2>
      <ul className="offers__list">
        {news.length > 0 && (
          <li className="offers__news" role="status">
            <div>
              {news.map((line) => (
                <p key={line} className="offers__text">
                  {line}
                </p>
              ))}
            </div>
            <button type="button" className="offers__dismiss" aria-label="Dismiss trade news" onClick={onDismissNews}>
              ✕
            </button>
          </li>
        )}
        {view.offers.map((offer) => {
          const from = getPlayer(view, offer.from);
          const to = getPlayer(view, offer.to);
          return (
            <li key={offer.id} className="offers__item" style={{ "--player-color": from?.color } as CSSProperties}>
              <p className="offers__text">{offerText(view, offer)}</p>
              <div className="offers__foot">
                {isBeingRead(offer) ? (
                  <span className="offers__waiting offers__waiting--reading" role="status">
                    👀 {to?.name} is looking at it
                  </span>
                ) : (
                  <span className="offers__waiting">{to?.name} to answer</span>
                )}
                <button
                  type="button"
                  className="offers__button"
                  disabled={waitReason !== null}
                  title={waitReason ?? `Open ${from?.name}'s offer`}
                  aria-label={`Open ${from?.name}'s offer to ${to?.name}`}
                  onClick={() => onOpen(offer.id)}
                >
                  Open
                </button>
                {canWithdraw(offer) && (
                  <button
                    type="button"
                    className="offers__button"
                    disabled={waitReason !== null}
                    title={waitReason ?? `Withdraw ${from?.name}'s offer`}
                    aria-label={`Withdraw ${from?.name}'s offer to ${to?.name}`}
                    onClick={() => onWithdraw(offer.id, offer.from)}
                  >
                    Withdraw
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
