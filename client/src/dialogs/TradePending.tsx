import type { GameState, PlayerId, TradeOffer } from "@game/shared";
import { offerText } from "./tradeInfo.js";

interface TradePendingProps {
  state: GameState;
  offer: TradeOffer;
  /** Events are playing: the button waits. */
  busy: boolean;
  onCancel: (playerId: PlayerId) => void;
}

/**
 * An offer is open and waiting for its answer. Until the answer screen exists
 * (step 4.5) the player who made it can only withdraw it, so a game is never
 * left waiting.
 */
export function TradePending({ state, offer, busy, onCancel }: TradePendingProps) {
  return (
    <div className="dialog-backdrop">
      <div className="dialog trade-pending" role="dialog" aria-modal="true" aria-labelledby="trade-pending-title">
        <h2 className="trade__title" id="trade-pending-title">
          Offer sent
        </h2>
        <p className="trade__summary">{offerText(state, offer)}</p>
        <div className="dialog__actions">
          <button className="secondary-button" disabled={busy} onClick={() => onCancel(offer.from)}>
            Withdraw offer
          </button>
        </div>
      </div>
    </div>
  );
}
