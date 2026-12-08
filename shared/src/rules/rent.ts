import type { GameEvent, RentWaivedReason } from "../actions.js";
import { BOARD, STATION_RENT, UTILITY_MULTIPLIER, groupTiles, type OwnableTile } from "../board.js";
import { diceTotal } from "../movement.js";
import type { GameState, Player, PlayerId } from "../types.js";
import { transfer } from "./money.js";

/** How many tiles of a type (station or utility) a player owns, mortgaged ones included. */
function countOwned(state: GameState, ownerId: PlayerId, type: "station" | "utility"): number {
  return BOARD.filter((tile) => tile.type === type && state.properties[tile.index]?.owner === ownerId).length;
}

/** Whether a player owns every property in a colour group (mortgaged ones count). */
export function ownsWholeGroup(state: GameState, ownerId: PlayerId, tileIndex: number): boolean {
  const tile = BOARD[tileIndex];
  if (tile?.type !== "property") return false;
  return groupTiles(tile.group).every((index) => state.properties[index]?.owner === ownerId);
}

/**
 * What landing on an owned tile costs right now, and why. The same answer
 * drives `chargeRent` and the screen's "rent now", so the two can't differ.
 */
export type RentQuote =
  /** No rent: the tile is mortgaged, or its owner is in jail with that setting off. */
  | { type: "waived"; amount: 0; reason: RentWaivedReason }
  /** `buildings` 1–4 houses, 5 a hotel; `doubled` for a whole colour set without buildings. */
  | { type: "property"; amount: number; buildings: number; doubled: boolean }
  /** `owned`: how many stations the owner has. */
  | { type: "station"; amount: number; owned: number }
  /** `multiplier` × the dice total; `amount` uses the current roll (0 before any roll). */
  | { type: "utility"; amount: number; multiplier: number; owned: number };

/**
 * The rent for landing on `tile` now (for anyone but its owner), with the
 * reason; null when nobody owns it. Utilities use the current roll.
 */
export function rentQuote(state: GameState, tile: OwnableTile): RentQuote | null {
  const property = state.properties[tile.index];
  const ownerId = property?.owner;
  if (!property || !ownerId) return null;

  if (property.mortgaged) return { type: "waived", amount: 0, reason: "mortgaged" };
  const owner = state.players.find((p) => p.id === ownerId);
  if (owner?.inJail && !state.settings.collectRentInJail) return { type: "waived", amount: 0, reason: "ownerInJail" };

  return fullRent(state, tile, ownerId, state.turn.lastRoll ? diceTotal(state.turn.lastRoll) : 0);
}

/**
 * The rent `ownerId`'s tile asks, leaving aside whether it is waived. `dice` is
 * the dice total a utility multiplies.
 */
export function fullRent(
  state: GameState,
  tile: OwnableTile,
  ownerId: PlayerId,
  dice: number,
): Exclude<RentQuote, { type: "waived" }> {
  switch (tile.type) {
    case "property": {
      const buildings = state.properties[tile.index]?.buildings ?? 0;
      if (buildings > 0) return { type: "property", amount: tile.rent[buildings] ?? 0, buildings, doubled: false };
      const doubled = state.settings.doubleRentOnFullSet && ownsWholeGroup(state, ownerId, tile.index);
      return { type: "property", amount: doubled ? tile.rent[0] * 2 : tile.rent[0], buildings: 0, doubled };
    }
    case "station": {
      const owned = countOwned(state, ownerId, "station");
      return { type: "station", amount: STATION_RENT[owned - 1] ?? 0, owned };
    }
    case "utility": {
      const owned = countOwned(state, ownerId, "utility");
      const multiplier = UTILITY_MULTIPLIER[owned - 1] ?? 0;
      return { type: "utility", amount: multiplier * dice, multiplier, owned };
    }
  }
}

/**
 * On landing on a tile someone else owns: pay them rent, unless it's
 * mortgaged or (with the setting off) the owner is in jail.
 * Changes `draft` in place.
 */
export function chargeRent(draft: GameState, player: Player, tile: OwnableTile): GameEvent[] {
  const ownerId = draft.properties[tile.index]?.owner;
  if (!ownerId || ownerId === player.id) return [];
  const owner = draft.players.find((p) => p.id === ownerId);
  if (!owner || owner.bankrupt) return [];

  const quote = rentQuote(draft, tile);
  if (!quote) return [];
  if (quote.type === "waived") {
    return [{ type: "rentWaived", playerId: player.id, ownerId, tileIndex: tile.index, reason: quote.reason }];
  }
  return transfer(draft, player.id, ownerId, quote.amount, "rent", tile.index);
}
