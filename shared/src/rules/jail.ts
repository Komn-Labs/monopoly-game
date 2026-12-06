import type { GameEvent, JailReason } from "../actions.js";
import { JAIL_INDEX } from "../board.js";
import { JAIL_CARD_ID } from "../cards.js";
import { JAIL_FINE } from "../config.js";
import type { GameState, Player } from "../types.js";
import { payFee } from "./money.js";

/** After this many failed rolls for doubles, the player must pay the fine and move. */
export const MAX_JAIL_ROLLS = 3;

/**
 * Send a player straight to jail: no Start bonus, and their turn is over.
 * Changes `draft` and `player` in place.
 */
export function sendToJail(draft: GameState, player: Player, reason: JailReason): GameEvent[] {
  player.position = JAIL_INDEX;
  player.inJail = true;
  player.jailTurns = 0;
  draft.turn.rollAgain = false;
  draft.turn.stage = { type: "awaitingEndTurn" };
  return [{ type: "wentToJail", playerId: player.id, reason }];
}

/** Let a player out of jail. They stay on the Jail tile until they move. */
export function release(player: Player): void {
  player.inJail = false;
  player.jailTurns = 0;
}

/** Pay the fine to leave jail before rolling. The player then rolls as normal. */
export function payJailFine(draft: GameState, player: Player): GameEvent[] {
  const events = payFee(draft, player, JAIL_FINE, "jailFine");
  release(player);
  events.push({ type: "leftJail", playerId: player.id, how: "paidFine" });
  return events;
}

/** Use a held jail card to leave jail; it goes back to the bottom of its deck. */
export function useJailCard(draft: GameState, player: Player): GameEvent[] {
  const deck = player.jailCards.shift()!;
  draft.decks[deck].push(JAIL_CARD_ID[deck]);
  release(player);
  return [{ type: "leftJail", playerId: player.id, how: "usedCard" }];
}
