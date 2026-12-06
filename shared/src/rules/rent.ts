import type { GameEvent } from "../actions.js";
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
 * The rent for landing on an owned tile, ignoring who lands there and whether
 * the owner is in jail. Mortgaged tiles charge nothing. Utilities use the
 * current roll.
 */
export function rentFor(state: GameState, tile: OwnableTile): number {
  const property = state.properties[tile.index];
  const owner = property?.owner;
  if (!property || !owner || property.mortgaged) return 0;

  switch (tile.type) {
    case "property": {
      if (property.buildings > 0) return tile.rent[property.buildings] ?? 0;
      const base = tile.rent[0];
      return state.settings.doubleRentOnFullSet && ownsWholeGroup(state, owner, tile.index) ? base * 2 : base;
    }
    case "station":
      return STATION_RENT[countOwned(state, owner, "station") - 1] ?? 0;
    case "utility": {
      const multiplier = UTILITY_MULTIPLIER[countOwned(state, owner, "utility") - 1] ?? 0;
      return state.turn.lastRoll ? multiplier * diceTotal(state.turn.lastRoll) : 0;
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

  const waived = (reason: "mortgaged" | "ownerInJail"): GameEvent[] => [
    { type: "rentWaived", playerId: player.id, ownerId, tileIndex: tile.index, reason },
  ];
  if (draft.properties[tile.index]!.mortgaged) return waived("mortgaged");
  if (owner.inJail && !draft.settings.collectRentInJail) return waived("ownerInJail");

  return transfer(draft, player.id, ownerId, rentFor(draft, tile), "rent", tile.index);
}
