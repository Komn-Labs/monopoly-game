import { useEffect, useRef, useState } from "react";
import { actionRejection, type GameState, type PlayerId } from "@game/shared";
import { GROUP_COLORS, tileIcon } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
import { auctionStatus, cannotBid, defaultBidder, initial, quickBids } from "./auctionInfo.js";
import { TileCard } from "./TileCard.js";

interface AuctionDialogProps {
  /** The engine's state, waiting at an auction. */
  state: GameState;
  /** Events are playing: the buttons wait. */
  busy: boolean;
  /** How long without a new bid ends the auction, for the countdown. */
  countdownMs: number;
  onBid: (playerId: PlayerId, amount: number) => void;
  onClose: () => void;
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
 * make, with the raise beneath. On one screen anyone can bid, so round tokens
 * say who is bidding (the next player in line is picked for you). On the right
 * the tile's own card with its rents. What works, and why not, comes from the
 * engine. Each new bid restarts the countdown; when it ends the hook closes
 * the auction.
 */
export function AuctionDialog({ state, busy, countdownMs, onBid, onClose }: AuctionDialogProps) {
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

  // Whoever was picked, as long as they can still bid; otherwise the next player in line.
  const bidderId = picked && cannotBid(state, picked) === null ? picked : defaultBidder(state);
  const bidder = state.players.find((p) => p.id === bidderId) ?? null;
  const bids = bidder ? quickBids(state, bidder.id) : [];
  const stuck = !bidder ? "Nobody can bid any more" : bids.every((bid) => bid.reason !== null) ? bids[0]?.reason : null;
  const groupColor = tile.type === "property" ? GROUP_COLORS[tile.group] : "#8a93a8";
  const icon = tile.type === "property" ? null : tileIcon(tile);
  const canClose = actionRejection(state, state.players[state.currentPlayerIndex]!.id, { type: "closeAuction" }) === null;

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

            <div className="auction__who">
              <span className="auction__label">I’m bidding…</span>
              <span className="auction__tokens" role="group" aria-label="Who is bidding?">
                {state.players
                  .filter((p) => !p.bankrupt)
                  .map((player) => {
                    const reason = cannotBid(state, player.id);
                    const chosen = player.id === bidderId;
                    return (
                      <button
                        key={player.id}
                        className={`auction__token${chosen ? " auction__token--chosen" : ""}`}
                        style={{ background: player.color }}
                        disabled={busy || reason !== null}
                        aria-pressed={chosen}
                        aria-label={`${player.name}, ${formatMoney(player.cash)}${reason ? `: ${reason}` : ""}`}
                        title={`${player.name} · ${formatMoney(player.cash)}${reason ? `\n${reason}` : ""}`}
                        onClick={() => setPicked(player.id)}
                      >
                        {initial(player.name)}
                      </button>
                    );
                  })}
              </span>
            </div>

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

        <button className="secondary-button auction__close" disabled={busy || !canClose} onClick={onClose}>
          {leader ? "🔨 Sold! End it now" : "No bids: end it now"}
        </button>
      </div>
    </div>
  );
}
