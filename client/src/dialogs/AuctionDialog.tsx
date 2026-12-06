import { actionRejection, type GameState, type PlayerId } from "@game/shared";
import { GROUP_COLORS, tileIcon } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
import { auctionStatus, bidderNote, quickBids } from "./auctionInfo.js";

interface AuctionDialogProps {
  /** The engine's state, waiting at an auction. */
  state: GameState;
  /** Events are playing: the buttons wait. */
  busy: boolean;
  /** How long without a new bid ends the auction, for the countdown bar. */
  countdownMs: number;
  onBid: (playerId: PlayerId, amount: number) => void;
  onClose: () => void;
}

/**
 * The auction for a declined tile. On one screen anyone can bid, so every
 * player has their own row of buttons; which ones work (and why not) comes
 * from the engine. The bar runs down the time left: each new bid restarts it,
 * and when it ends the hook closes the auction.
 */
export function AuctionDialog({ state, busy, countdownMs, onBid, onClose }: AuctionDialogProps) {
  const status = auctionStatus(state);
  if (!status) return null;
  const { tile, highBid, leader, minimum } = status;
  const groupColor = tile.type === "property" ? GROUP_COLORS[tile.group] : null;
  const icon = tile.type === "property" ? null : tileIcon(tile);
  const canClose = actionRejection(state, state.players[state.currentPlayerIndex]!.id, { type: "closeAuction" }) === null;

  return (
    <div className="dialog-backdrop">
      <div className="dialog auction" role="dialog" aria-modal="true" aria-labelledby="auction-title">
        <header className="auction__tile" style={groupColor ? { borderTopColor: groupColor } : undefined}>
          <span className="auction__kicker">Auction</span>
          <h2 className="auction__name" id="auction-title">
            {icon && <span aria-hidden>{icon} </span>}
            {tile.name}
          </h2>
          <span className="auction__price">Price {formatMoney(tile.price)}</span>
        </header>

        <p className="auction__high" aria-live="polite">
          {leader ? (
            <>
              <span className="turn__dot" style={{ background: leader.color }} aria-hidden />
              <strong>{leader.name}</strong> leads with <strong>{formatMoney(highBid)}</strong>
            </>
          ) : (
            <>No bids yet. First bid at least {formatMoney(minimum)}.</>
          )}
        </p>

        <ul className="auction__players">
          {state.players
            .filter((p) => !p.bankrupt)
            .map((player) => {
              const note = bidderNote(state, player.id);
              const isLeader = leader?.id === player.id;
              return (
                <li key={player.id} className={`auction__player${isLeader ? " auction__player--leader" : ""}`}>
                  <span className="auction__who">
                    <span className="turn__dot" style={{ background: player.color }} aria-hidden />
                    <span>
                      <strong>{player.name}</strong> · {formatMoney(player.cash)}
                      {note && <small className="auction__note">{note}</small>}
                    </span>
                  </span>
                  <span className="auction__bids">
                    {quickBids(state, player.id).map((bid) => (
                      <button
                        key={bid.label}
                        className="auction__bid"
                        style={{ background: player.color }}
                        disabled={busy || bid.reason !== null}
                        title={bid.reason ?? `${player.name} bids ${formatMoney(bid.amount)}`}
                        aria-label={`${player.name} bids ${formatMoney(bid.amount)}`}
                        onClick={() => onBid(player.id, bid.amount)}
                      >
                        {bid.label}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
        </ul>

        <div className="card-timer" aria-hidden>
          {/* Keyed by the bid: a new bid starts the bar again, as it starts the countdown. */}
          <div
            key={`${highBid}:${leader?.id ?? ""}`}
            className="card-timer__bar"
            style={{ animationDuration: `${countdownMs}ms` }}
          />
        </div>
        <button className="secondary-button auction__close" disabled={busy || !canClose} onClick={onClose}>
          {leader ? "Sold! End the auction now" : "No bids: end the auction now"}
        </button>
      </div>
    </div>
  );
}
