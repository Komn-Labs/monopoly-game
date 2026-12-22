import { useState, type CSSProperties } from "react";
import { getPlayer, type GameState, type PlayerId, type TradeOffer } from "@game/shared";
import { offerText } from "../dialogs/tradeInfo.js";
import { useLook } from "../themes/ThemeRoot.js";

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
  /** On a phone the list is in a sheet of its own (8.4): no drawer, and it says when it is empty. */
  inSheet?: boolean;
}

/**
 * Beside the board while play goes on: the trade offers waiting for an answer,
 * each opened again here, and the news of offers that just ended. In a theme
 * with pictures it is a drawer at the foot of the panel: always there, closed
 * until pressed, with a red dot while there is something not looked at yet.
 */
export function OffersPanel({ view, news, onDismissNews, waitReason, onOpen, canWithdraw = () => true, isBeingRead = () => false, onWithdraw, inSheet = false }: OffersPanelProps) {
  const look = useLook();
  const [open, setOpen] = useState(false);
  // What was there when the drawer was last opened or closed: anything else is new.
  const [seen, setSeen] = useState<{ news: string[]; offers: number[] }>({ news: [], offers: [] });
  const nothing = view.offers.length === 0 && news.length === 0;
  if (nothing && !look && !inSheet) return null;

  const title = view.offers.length > 0 ? "Waiting offers" : "Trade news";
  const list = (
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
  );

  if (inSheet) {
    return (
      <section className="offers offers--sheet" aria-label={title}>
        {nothing ? <p className="offers__none">No offers waiting.</p> : list}
      </section>
    );
  }

  if (look) {
    const unseen = !open && ((news.length > 0 && news !== seen.news) || view.offers.some((offer) => !seen.offers.includes(offer.id)));
    return (
      <section className={`offers ${open ? "offers--open" : ""}`} aria-labelledby="offers-title">
        <h2 className="offers__title" id="offers-title">
          <button
            type="button"
            className="offers__toggle"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
              setSeen({ news, offers: view.offers.map((offer) => offer.id) });
            }}
          >
            <svg className="offers__icon" viewBox="0 0 24 24" aria-hidden>
              <rect x="2.5" y="3.5" width="19" height="17" rx="2.5" />
              <path d="M10 8.5h8M10 12h8M10 15.5h8M6.4 8.5h.1M6.4 12h.1M6.4 15.5h.1" />
            </svg>
            {title}
            {view.offers.length > 0 && ` (${view.offers.length})`}
            {unseen && <span className="offers__new" role="img" aria-label="New" />}
            <svg className="offers__chevron" viewBox="0 0 24 24" aria-hidden>
              <path d="M5 9l7 7 7-7" />
            </svg>
          </button>
        </h2>
        {open && (nothing ? <p className="offers__none">No trades to show.</p> : list)}
        {/* The list says it itself while the drawer is open. */}
        <p className="spoken" role="status">
          {open ? "" : news.join(" ")}
        </p>
      </section>
    );
  }

  return (
    <section className="offers" aria-labelledby="offers-title">
      <h2 className="offers__title" id="offers-title">
        {title}
      </h2>
      {list}
    </section>
  );
}
