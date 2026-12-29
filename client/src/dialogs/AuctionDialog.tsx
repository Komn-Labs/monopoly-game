import { useEffect, useRef, useState } from "react";
import { formatMoney, type GameState, type PlayerId } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";
import { playSound } from "../game/sound.js";
import { useTouchScreen, usePhoneLayout } from "../game/usePhoneLayout.js";
import { auctionStatus, cannotBid, defaultBidder, nextBidder, quickBids } from "./auctionInfo.js";
import { CardPlayer } from "./CardCorner.js";
import { PlaceCard } from "./PlaceCard.js";
import type { Viewer } from "../game/viewer.js";

interface AuctionDialogProps {
  /** The engine's state, waiting at an auction. */
  state: GameState;
  /** The player this screen plays: online they bid only as themselves. Null (one screen): anyone, in turn. */
  me?: Viewer;
  /** Events are playing: the buttons wait. */
  busy: boolean;
  /** How long without a new bid ends the auction, for the countdown. */
  countdownMs: number;
  onBid: (playerId: PlayerId, amount: number) => void;
}

/** The last seconds of an auction are heard. */
const TICKS = 3;
/** The card's foot on a phone, in card units: two rows of 44 px, the one saying whose bid it is and Pass, and the three bids (13.2). */
const PHONE_FOOT = 196;

/** Whole seconds left of `ms`, counting down from the moment `round` changes. */
function useSecondsLeft(round: string, ms: number): number {
  const [left, setLeft] = useState(Math.ceil(ms / 1000));
  useEffect(() => {
    const end = Date.now() + ms;
    const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [round, ms]);
  return left;
}

/**
 * The auction for a declined tile. On the left the price and the player in
 * front (it changes whenever someone bids more, and the last raise shows
 * beside it), a countdown, and the bid buttons: each shows the price it would
 * make, with the raise beneath. On one screen anyone can bid, so the buttons
 * bid for the next player in line, named above them ("Pass" hands the bid on
 * to the next one). There is no button to end it: when the countdown ends, the
 * highest bidder gets the tile, and with no bid nobody does. On the right
 * the tile's own card with its rents. What works, and why not, comes from the
 * engine. Each new bid restarts the countdown; when it ends the hook closes
 * the auction.
 */
export function AuctionDialog({ state, me = null, busy, countdownMs, onBid }: AuctionDialogProps) {
  const [picked, setPicked] = useState<PlayerId | null>(null);
  const status = auctionStatus(state);
  const highBid = status?.highBid ?? 0;
  const leader = status?.leader ?? null;
  const round = `${highBid}:${leader?.id ?? ""}`;
  const secondsLeft = useSecondsLeft(round, countdownMs);
  useEffect(() => {
    if (secondsLeft >= 1 && secondsLeft <= TICKS) playSound("tick");
  }, [secondsLeft]);

  // How much the last bid raised the price, shown beside it until the next one.
  const [raise, setRaise] = useState(0);
  const previous = useRef(highBid);
  useEffect(() => {
    setRaise(highBid > previous.current ? highBid - previous.current : 0);
    previous.current = highBid;
  }, [highBid]);

  const look = useLook();
  const narrow = usePhoneLayout();
  // Fingers need the taller foot on a tablet too (13.6).
  const phone = useTouchScreen() || narrow;
  if (!status) return null;
  const { tile, minimum } = status;

  // Online the bidder is this screen's player. On one screen it is whoever's bid it is: the player
  // who was passed to, as long as they can still bid; otherwise the next in line.
  const bidderId = me ?? (picked && cannotBid(state, picked) === null ? picked : defaultBidder(state));
  const bidder = state.players.find((p) => p.id === bidderId) ?? null;
  const afterBidder = me === null && bidderId ? nextBidder(state, bidderId) : null;
  const bids = bidder ? quickBids(state, bidder.id) : [];
  const stuck = !bidder ? "Nobody can bid any more" : bids.every((bid) => bid.reason !== null) ? bids[0]?.reason : null;

  const bidButtons = bids.map((bid) => (
    <button
      key={bid.label}
      className="auction__bid"
      style={{ background: bidder?.color }}
      disabled={busy || bid.reason !== null}
      title={bid.reason ?? `${bidder?.name} bids ${formatMoney(bid.amount, state)}`}
      aria-label={`${bidder?.name} bids ${formatMoney(bid.amount, state)}`}
      onClick={() => bidder && onBid(bidder.id, bid.amount)}
    >
      <span className="auction__bid-total">{formatMoney(bid.amount, state)}</span>
      <span className="auction__bid-raise">{bid.label}</span>
    </button>
  ));

  // One card. Who is in front and the time left are on its picture, the bid over its price, the bids at its foot.
  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog--card" role="dialog" aria-modal="true" aria-labelledby="auction-kicker auction-title">
        <p className="spoken" id="auction-kicker">
          Auction
        </p>
        <PlaceCard
          tile={tile}
          settings={state.settings}
          titleId="auction-title"
          currentRow={null}
          mortgaged={false}
          footHeight={phone ? PHONE_FOOT : 112}
          top={
            <>
              <CardPlayer look={look} player={leader}>
                No bids yet
              </CardPlayer>
              <span className="card-clock" role="timer" aria-live="off" aria-label={`Closing in ${secondsLeft} seconds`}>
                <svg key={round} viewBox="0 0 48 48" aria-hidden>
                  <circle cx="24" cy="24" r="21" pathLength="100" style={{ animationDuration: `${countdownMs}ms` }} />
                </svg>
                {secondsLeft}
              </span>
            </>
          }
          lead={{
            label: (
              <>
                {look.icon("auction")} {leader ? "Highest bid" : "First bid from"}
              </>
            ),
            value: (
              <>
                {raise > 0 && (
                  <span className="auction__raise" key={`raise-${round}`}>
                    +{formatMoney(raise, state)}
                  </span>
                )}
                <span className="place-card__bid" key={round}>
                  {formatMoney(leader ? highBid : minimum, state)}
                </span>
              </>
            ),
          }}
          foot={
            <div className="card-bids">
              <p className="card-bids__turn">
                {stuck ? (
                  <span>{stuck}</span>
                ) : (
                  <span>
                    <strong>{me === null ? `${bidder?.name}’s` : "Your"}</strong> bid
                  </span>
                )}
                {afterBidder && afterBidder !== bidderId && (
                  <button className="link-button" disabled={busy} onClick={() => setPicked(afterBidder)}>
                    Pass ›
                  </button>
                )}
              </p>
              {bidButtons}
            </div>
          }
        />
      </div>
    </div>
  );
}
