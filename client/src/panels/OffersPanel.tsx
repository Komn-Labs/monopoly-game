import type { CSSProperties } from "react";
import { getPlayer, type GameState, type PlayerId } from "@game/shared";
import { offerText } from "../dialogs/tradeInfo.js";

interface OffersPanelProps {
  /** What the players see now, so an offer appears and goes in step with playback. */
  view: GameState;
  /** Why the buttons wait (events playing, an auction), or null when they work. */
  waitReason: string | null;
  onWithdraw: (offerId: number, fromId: PlayerId) => void;
}

/**
 * The trade offers waiting for an answer, beside the board while play goes on.
 * Until the offers screen (step 4.6) an offer can only be withdrawn.
 */
export function OffersPanel({ view, waitReason, onWithdraw }: OffersPanelProps) {
  if (view.offers.length === 0) return null;
  return (
    <section className="offers" aria-labelledby="offers-title">
      <h2 className="offers__title" id="offers-title">
        Waiting offers
      </h2>
      <ul className="offers__list">
        {view.offers.map((offer) => {
          const from = getPlayer(view, offer.from);
          const to = getPlayer(view, offer.to);
          return (
            <li key={offer.id} className="offers__item" style={{ "--player-color": from?.color } as CSSProperties}>
              <p className="offers__text">{offerText(view, offer)}</p>
              <div className="offers__foot">
                <span className="offers__waiting">{to?.name} to answer</span>
                <button
                  type="button"
                  className="offers__withdraw"
                  disabled={waitReason !== null}
                  title={waitReason ?? `Withdraw ${from?.name}'s offer`}
                  aria-label={`Withdraw ${from?.name}'s offer to ${to?.name}`}
                  onClick={() => onWithdraw(offer.id, offer.from)}
                >
                  Withdraw
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
