import { useEffect, useRef, useState } from "react";
import type { GameState, PlayerId } from "@game/shared";
import { GROUP_COLORS, tileIcon } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
import { auctionStatus, cannotBid, defaultBidder, initial, nextBidder, quickBids } from "./auctionInfo.js";
import { TileCard } from "./TileCard.js";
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

  // How much the last bid raised the price, shown beside it until the next one.
  const [raise, setRaise] = useState(0);
  const previous = useRef(highBid);
  useEffect(() => {
    setRaise(highBid > previous.current ? highBid - previous.current : 0);
    previous.current = highBid;
  }, [highBid]);

  if (!status) return null;
  const { tile, minimum } = status;

  // Online the bidder is this screen's player. On one screen it is whoever's bid it is: the player
  // who was passed to, as long as they can still bid; otherwise the next in line.
  const bidderId = me ?? (picked && cannotBid(state, picked) === null ? picked : defaultBidder(state));
  const bidder = state.players.find((p) => p.id === bidderId) ?? null;
  const afterBidder = me === null && bidderId ? nextBidder(state, bidderId) : null;
  const bids = bidder ? quickBids(state, bidder.id) : [];
  const stuck = !bidder ? "Nobody can bid any more" : bids.every((bid) => bid.reason !== null) ? bids[0]?.reason : null;
  const groupColor = tile.type === "property" ? GROUP_COLORS[tile.group] : "#8a93a8";
  const icon = tile.type === "property" ? null : tileIcon(tile);

  return (
    <div className="dialog-backdrop">
      <div className="dialog auction" role="dialog" aria-modal="true" aria-labelledby="auction-title">
        <p className="auction__kicker">Auction</p>
        <h2 className="auction__name" id="auction-title">
          <span className="auction__chip" style={{ background: groupColor }} aria-hidden>
            {icon}
          </span>
          {tile.name}
        </h2>

        <div className="auction__body">
          <section className="auction__left" aria-label="The bidding">
            <p className="auction__label">Current bid</p>
            <div className="auction__current" aria-live="polite">
              {leader ? (
                <>
                  <span className="auction__token auction__token--big" style={{ background: leader.color }} title={leader.name}>
                    {initial(leader.name)}
                  </span>
                  <span className="auction__price" key={round}>
                    {formatMoney(highBid)}
                  </span>
                  {raise > 0 && (
                    <span className="auction__raise" key={`raise-${round}`}>
                      +{formatMoney(raise)}
                    </span>
                  )}
                </>
              ) : (
                <span className="auction__none">
                  No bids yet
                  <small className="auction__opening">Opening bid from {formatMoney(minimum)}</small>
                </span>
              )}
            </div>

            <div className="auction__clock">
              <div className="card-timer auction__timer" aria-hidden>
                <div key={round} className="card-timer__bar" style={{ animationDuration: `${countdownMs}ms` }} />
              </div>
              <span className="auction__seconds">
                Closing in {secondsLeft}… 🔨
              </span>
            </div>

            {bidder && (
              <p className="auction__turn">
                <span className="auction__token auction__token--small" style={{ background: bidder.color }} aria-hidden>
                  {initial(bidder.name)}
                </span>
                <span>
                  <strong>{bidder.name}</strong>’s bid
                </span>
                {afterBidder && afterBidder !== bidderId && (
                  <button className="link-button auction__pass" disabled={busy} onClick={() => setPicked(afterBidder)}>
                    Pass ›
                  </button>
                )}
              </p>
            )}

            <div className="auction__bids">
              {bids.map((bid) => (
                <button
                  key={bid.label}
                  className="auction__bid"
                  style={{ background: bidder?.color }}
                  disabled={busy || bid.reason !== null}
                  title={bid.reason ?? `${bidder?.name} bids ${formatMoney(bid.amount)}`}
                  aria-label={`${bidder?.name} bids ${formatMoney(bid.amount)}`}
                  onClick={() => bidder && onBid(bidder.id, bid.amount)}
                >
                  <span className="auction__bid-total">{formatMoney(bid.amount)}</span>
                  <span className="auction__bid-raise">{bid.label}</span>
                </button>
              ))}
            </div>
            {stuck && (
              <p className="dialog__reason" role="note">
                {stuck}
              </p>
            )}

            {leader && (
              <p className="auction__line">
                <span className="auction__dot" style={{ background: leader.color }} aria-hidden />
                <strong>{leader.name}</strong> bids {formatMoney(highBid)}
              </p>
            )}
          </section>

          <div className="dialog--tile auction__card">
            <TileCard tile={tile} settings={state.settings} />
          </div>
        </div>

      </div>
    </div>
  );
}
