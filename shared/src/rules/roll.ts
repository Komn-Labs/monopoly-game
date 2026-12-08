import type { GameEvent } from "../actions.js";
import { JAIL_FINE } from "../config.js";
import { diceTotal, isDoubles } from "../movement.js";
import type { GameState, Player } from "../types.js";
import { amountOwed } from "./debt.js";
import { rollGameDice } from "./dice.js";
import { MAX_JAIL_ROLLS, release, sendToJail } from "./jail.js";
import { resolveLanding } from "./landing.js";
import { payFee } from "./money.js";
import { moveForward } from "./move.js";
import { stageAfterMove } from "./stage.js";

/** Rolling this many doubles in a row in one turn sends the player to jail. */
export const MAX_DOUBLES = 3;

/** Roll the dice: a normal roll, or a roll for doubles when in jail. Changes `draft` in place. */
export function roll(draft: GameState, player: Player): GameEvent[] {
  return player.inJail ? rollInJail(draft, player) : rollAndMove(draft, player);
}

function rollAndMove(draft: GameState, player: Player): GameEvent[] {
  const dice = rollGameDice(draft);
  const doubles = isDoubles(dice);
  draft.turn.lastRoll = dice;
  draft.turn.rollAgain = doubles;
  const events: GameEvent[] = [{ type: "diceRolled", playerId: player.id, dice, doubles }];

  if (doubles) {
    draft.turn.doublesCount += 1;
    if (draft.turn.doublesCount >= MAX_DOUBLES) {
      return [...events, ...sendToJail(draft, player, "threeDoubles")];
    }
  }
  return [...events, ...moveAndLand(draft, player, diceTotal(dice))];
}

/**
 * In jail: doubles get you out and you move (no extra roll). Otherwise you
 * stay. On the last allowed attempt the fine is due: once it is paid in full
 * you leave without moving and the turn passes (`leaveOncePaid`).
 */
function rollInJail(draft: GameState, player: Player): GameEvent[] {
  const dice = rollGameDice(draft);
  const doubles = isDoubles(dice);
  draft.turn.lastRoll = dice;
  draft.turn.rollAgain = false;
  const events: GameEvent[] = [{ type: "diceRolled", playerId: player.id, dice, doubles }];

  if (doubles) {
    release(player);
    events.push({ type: "leftJail", playerId: player.id, how: "rolledDoubles" });
    return [...events, ...moveAndLand(draft, player, diceTotal(dice))];
  }

  player.jailTurns += 1;
  draft.turn.stage = { type: "awaitingEndTurn" };
  const stayed: GameEvent = { type: "stayedInJail", playerId: player.id, failedRolls: player.jailTurns };
  if (player.jailTurns < MAX_JAIL_ROLLS) return [...events, stayed];

  // Last attempt failed: the fine is charged. Unable to pay it all, the player stays and owes the rest.
  events.push(...payFee(draft, player, JAIL_FINE, "jailFine"));
  return amountOwed(draft, player.id) > 0 ? [...events, stayed] : events;
}

/** Move forward, decide what the turn waits for next, then apply the tile landed on. */
function moveAndLand(draft: GameState, player: Player, steps: number): GameEvent[] {
  const events = moveForward(draft, player, steps);
  draft.turn.stage = stageAfterMove(draft, player);
  return [...events, ...resolveLanding(draft, player)];
}
