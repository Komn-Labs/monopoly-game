/**
 * What the auction window shows, worked out from the engine's state: the
 * quick-bid buttons for each player and why one is off. The amounts and
 * reasons come from the engine (`minimumBid`, `actionRejection`); nothing here
 * decides whether a bid is allowed.
 */
import {
  AUCTION_MIN_RAISE,
  actionRejection,
  getPlayer,
  minimumBid,
  pendingAuction,
  type GameState,
  type OwnableTile,
  type Player,
  type PlayerId,
} from "@game/shared";

/** The quick-bid buttons add these to the highest bid (or to $0 before the first bid). */
export const QUICK_RAISES: readonly number[] = [AUCTION_MIN_RAISE, 50, 100];

export interface QuickBid {
  /** Button text, e.g. "+$50". */
  label: string;
  /** The bid it places: the highest bid plus the raise. */
  amount: number;
  /** Why the engine refuses this bid now, or null when it is allowed. */
  reason: string | null;
}

export interface AuctionStatus {
  tile: OwnableTile;
  highBid: number;
  /** The player leading, or null before the first bid. */
  leader: Player | null;
  /** The least the next bid can be. */
  minimum: number;
}

/** The auction in progress, or null when the game isn't waiting for one. */
export function auctionStatus(state: GameState): AuctionStatus | null {
  const auction = pendingAuction(state);
  const minimum = minimumBid(state);
  if (!auction || minimum === null) return null;
  const leader = auction.highBidderId === null ? null : (getPlayer(state, auction.highBidderId) ?? null);
  return { tile: auction.tile, highBid: auction.highBid, leader, minimum };
}

/** `playerId`'s quick-bid buttons, each with the engine's answer to "may I bid this?". */
export function quickBids(state: GameState, playerId: PlayerId): QuickBid[] {
  const auction = pendingAuction(state);
  if (!auction) return [];
  return QUICK_RAISES.map((raise) => {
    const amount = auction.highBid + raise;
    return { label: `+$${raise}`, amount, reason: actionRejection(state, playerId, { type: "bid", amount })?.reason ?? null };
  });
}

/**
 * One line under a player's name when they can't use any quick-bid button:
 * "Highest bid" for the leader, otherwise the engine's reason for the least bid
 * ("You have $5 and can't bid $10"). Null when they can bid.
 */
export function bidderNote(state: GameState, playerId: PlayerId): string | null {
  const auction = pendingAuction(state);
  const minimum = minimumBid(state);
  if (!auction || minimum === null) return null;
  if (auction.highBidderId === playerId) return "Highest bid";
  if (quickBids(state, playerId).some((bid) => bid.reason === null)) return null;
  return actionRejection(state, playerId, { type: "bid", amount: minimum })?.reason ?? null;
}
