import type { GameEvent, JailReason } from "../actions.js";
import { JAIL_INDEX } from "../board.js";
import { JAIL_CARD_ID } from "../cards.js";
import { JAIL_FINE } from "../config.js";
import type { GameState, Player } from "../types.js";
import { amountOwed } from "./debt.js";
import { payFee } from "./money.js";
import { endTurn } from "./turn.js";

/** After this many failed rolls for doubles, the player must pay the fine. */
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

/** Pay the fine to leave jail instead of rolling: the turn then passes. */
export function payJailFine(draft: GameState, player: Player): GameEvent[] {
  const events = payFee(draft, player, JAIL_FINE, "jailFine");
  release(player);
  events.push({ type: "leftJail", playerId: player.id, how: "paidFine" });
  return [...events, ...endTurn(draft)];
}

/** Use a held jail card to leave jail; it goes back to the bottom of its deck, and the turn passes. */
export function useJailCard(draft: GameState, player: Player): GameEvent[] {
  const deck = player.jailCards.shift()!;
  draft.decks[deck].push(JAIL_CARD_ID[deck]);
  release(player);
  return [{ type: "leftJail", playerId: player.id, how: "usedCard" }, ...endTurn(draft)];
}

/**
 * After a third failed roll the player stays in jail until the fine is paid in
 * full. Once they owe nothing they leave, without moving, and the turn passes.
 * `applyAction` runs this after every action, because the money can come from
 * the player's own sale or mortgage, or from another player accepting a trade.
 */
export function leaveOncePaid(draft: GameState): GameEvent[] {
  const player = draft.players[draft.currentPlayerIndex]!;
  if (player.jailTurns < MAX_JAIL_ROLLS || amountOwed(draft, player.id) > 0) return [];
  release(player);
  return [{ type: "leftJail", playerId: player.id, how: "thirdFailedRoll" }, ...endTurn(draft)];
}
