import type { GameEvent } from "../actions.js";
import { BOARD, isOwnable, type OwnableTile } from "../board.js";
import { AUCTION_MIN_BID, AUCTION_MIN_RAISE } from "../config.js";
import type { GameState, Player, PlayerId } from "../types.js";
import { formatMoney } from "../words.js";
import { transfer } from "./money.js";
import { stageAfterMove } from "./stage.js";

export interface PendingAuction {
  tile: OwnableTile;
  highBid: number;
  highBidderId: PlayerId | null;
}

/** The auction in progress, if the game is waiting on one. */
export function pendingAuction(state: GameState): PendingAuction | null {
  const { stage } = state.turn;
  if (stage.type !== "auction") return null;
  const tile = BOARD[stage.tileIndex];
  if (!tile || !isOwnable(tile)) return null;
  return { tile, highBid: stage.highBid, highBidderId: stage.highBidderId };
}

/**
 * The least the next bid can be: `AUCTION_MIN_BID` for the first bid, then
 * `AUCTION_MIN_RAISE` more than the highest. Null when there is no auction.
 */
export function minimumBid(state: GameState): number | null {
  const auction = pendingAuction(state);
  if (!auction) return null;
  return auction.highBidderId === null ? AUCTION_MIN_BID : auction.highBid + AUCTION_MIN_RAISE;
}

/** Put `tile` up for auction. Changes `draft` in place. */
export function startAuction(draft: GameState, tile: OwnableTile): GameEvent[] {
  draft.turn.stage = { type: "auction", tileIndex: tile.index, highBid: 0, highBidderId: null };
  return [{ type: "auctionStarted", tileIndex: tile.index }];
}

/** Why `player` can't bid `amount` now, or null if they can. */
export function checkBid(state: GameState, player: Player, amount: number): string | null {
  const auction = pendingAuction(state);
  if (!auction) return "There is no auction to bid in";
  if (auction.highBidderId === player.id) return "You already have the highest bid";
  const least = minimumBid(state)!;
  if (amount < least) {
    return auction.highBidderId === null
      ? `The first bid must be at least ${formatMoney(least, state)}`
      : `Bid at least ${formatMoney(least, state)}: ${formatMoney(AUCTION_MIN_RAISE, state)} more than the highest bid`;
  }
  if (amount > player.cash) return `You have ${formatMoney(player.cash, state)} and can't bid ${formatMoney(amount, state)}`;
  return null;
}

/** Make `player` the highest bidder. Call only after `checkBid` passes. Changes `draft` in place. */
export function bid(draft: GameState, player: Player, amount: number): GameEvent[] {
  const { tile } = pendingAuction(draft)!;
  draft.turn.stage = { type: "auction", tileIndex: tile.index, highBid: amount, highBidderId: player.id };
  return [{ type: "bidPlaced", playerId: player.id, tileIndex: tile.index, amount }];
}

/**
 * End the auction: the highest bidder pays their bid and gets the tile; with
 * no bids the bank keeps it. Then the turn goes on where the declined tile
 * left it. Changes `draft` in place.
 */
export function closeAuction(draft: GameState): GameEvent[] {
  const { tile, highBid, highBidderId } = pendingAuction(draft)!;
  const events: GameEvent[] = [];
  const winner = draft.players.find((p) => p.id === highBidderId);
  if (winner) {
    events.push({ type: "auctionWon", playerId: winner.id, tileIndex: tile.index, price: highBid });
    events.push(...transfer(draft, winner.id, "bank", highBid, "auction", tile.index));
    draft.properties[tile.index]!.owner = winner.id;
  } else {
    events.push({ type: "auctionUnsold", tileIndex: tile.index });
  }
  const current = draft.players[draft.currentPlayerIndex]!;
  draft.turn.stage = stageAfterMove(draft, current);
  return events;
}
