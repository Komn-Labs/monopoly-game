/**
 * What the auction window shows, worked out from the engine's state: who
 * leads, which players may bid, the quick-bid buttons and why one is off. The
 * amounts and reasons come from the engine (`minimumBid`, `actionRejection`);
 * nothing here decides whether a bid is allowed.
 */
import {
  AUCTION_MIN_RAISE,
  actionRejection,
  formatMoney,
  getPlayer,
  minimumBid,
  pendingAuction,
  type GameState,
  type OwnableTile,
  type Player,
  type PlayerId,
} from "@game/shared";

/** The quick-bid buttons add these to the highest bid (or to $0 before the first bid). */
export const QUICK_RAISES: readonly number[] = [AUCTION_MIN_RAISE, 10, 100];

export interface QuickBid {
  /** Button text, e.g. "+$10". */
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
    return { label: `+${formatMoney(raise, state)}`, amount, reason: actionRejection(state, playerId, { type: "bid", amount })?.reason ?? null };
  });
}

/**
 * Why `playerId` can't place even the least bid now, in the engine's words
 * ("You already have the highest bid", "You have $5 and can't bid $10"), or
 * null when they can bid.
 */
export function cannotBid(state: GameState, playerId: PlayerId): string | null {
  const minimum = minimumBid(state);
  if (minimum === null) return "There is no auction to bid in";
  return actionRejection(state, playerId, { type: "bid", amount: minimum })?.reason ?? null;
}

/**
 * The next player in turn order after `afterId` who can bid, going round the
 * table (and ending on `afterId` itself if nobody else can). Null when
 * nobody can.
 */
export function nextBidder(state: GameState, afterId: PlayerId): PlayerId | null {
  const { players } = state;
  const from = players.findIndex((p) => p.id === afterId);
  for (let step = 1; step <= players.length; step++) {
    const player = players[(from + step + players.length) % players.length]!;
    // A bot bids by itself (on one screen the people share the buttons).
    if (!player.bankrupt && !player.bot && cannotBid(state, player.id) === null) return player.id;
  }
  return null;
}

/**
 * Whose bid it is when nobody has passed: the next player in turn order after
 * the leader (or after the player whose turn it is, before the first bid) who
 * can bid. Null when nobody can, or there is no auction.
 */
export function defaultBidder(state: GameState): PlayerId | null {
  const auction = pendingAuction(state);
  if (!auction) return null;
  return nextBidder(state, auction.highBidderId ?? state.players[state.currentPlayerIndex]!.id);
}

/** A short name for a player's round token: "Ann" is A, "Mixed Tom" is MT, "Player 2" is P2. */
export function initial(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.map((word) => [...word][0]!.toUpperCase());
  const number = /^\d+$/.test(words.at(-1) ?? "") ? words.at(-1)! : "";
  const text = number ? `${letters[0]}${number}` : letters.slice(0, 2).join("");
  return text.slice(0, 3) || "?";
}
