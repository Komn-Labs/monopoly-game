import type { GameEvent } from "../actions.js";
import { BOARD, isOwnable, type OwnableTile } from "../board.js";
import type { GameState, Player, PropertyState } from "../types.js";
import { formatMoney, tileName } from "../words.js";
import { startAuction } from "./auction.js";
import { transfer } from "./money.js";
import { stageAfterMove } from "./stage.js";

interface PendingPurchase {
  tile: OwnableTile;
  property: PropertyState;
}

/** The tile the current player is deciding whether to buy, if any. */
export function pendingPurchase(state: GameState): PendingPurchase | null {
  const { stage } = state.turn;
  if (stage.type !== "awaitingBuyDecision") return null;
  const tile = BOARD[stage.tileIndex];
  const property = state.properties[stage.tileIndex];
  if (!tile || !isOwnable(tile) || !property) return null;
  return { tile, property };
}

/**
 * On landing on an ownable tile: if nobody owns it, wait for the player to
 * buy or decline. Changes `draft` in place.
 */
export function offerPurchase(draft: GameState, tile: OwnableTile): void {
  if (draft.properties[tile.index]?.owner === null) {
    draft.turn.stage = { type: "awaitingBuyDecision", tileIndex: tile.index };
  }
}

/** Why `player` can't buy the pending tile, or null if they can. */
export function checkBuy(state: GameState, player: Player): string | null {
  const pending = pendingPurchase(state);
  if (!pending) return "There is nothing to buy";
  const { tile, property } = pending;
  if (property.owner !== null) return `${tileName(state, tile.index)} is already owned`;
  if (player.cash < tile.price) {
    return `You need ${formatMoney(tile.price, state)} to buy ${tileName(state, tile.index)} and you have ${formatMoney(player.cash, state)}`;
  }
  return null;
}

/** Buy the pending tile. Call only after `checkBuy` passes. Changes `draft` and `player` in place. */
export function buy(draft: GameState, player: Player): GameEvent[] {
  const { tile, property } = pendingPurchase(draft)!;
  const events: GameEvent[] = [{ type: "bought", playerId: player.id, tileIndex: tile.index, price: tile.price }];
  events.push(...transfer(draft, player.id, "bank", tile.price, "purchase", tile.index));
  property.owner = player.id;
  draft.turn.stage = stageAfterMove(draft, player);
  return events;
}

/**
 * Decline the pending tile. With the `auctions` setting on it goes up for
 * auction; otherwise it stays unowned. Changes `draft` in place.
 */
export function decline(draft: GameState, player: Player): GameEvent[] {
  const { tile } = pendingPurchase(draft)!;
  const events: GameEvent[] = [{ type: "declined", playerId: player.id, tileIndex: tile.index }];
  if (draft.settings.auctions) {
    events.push(...startAuction(draft, tile));
  } else {
    draft.turn.stage = stageAfterMove(draft, player);
  }
  return events;
}
