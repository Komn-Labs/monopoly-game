import type { GameEvent } from "../actions.js";
import { BOARD_SIZE, PASS_START_BONUS } from "../board.js";
import { advance } from "../movement.js";
import type { GameState, Player } from "../types.js";
import { transfer } from "./money.js";

/**
 * Move a player forward, paying the Start bonus if they pass or land on Start.
 * Changes `draft` and `player` in place.
 */
export function moveForward(draft: GameState, player: Player, steps: number): GameEvent[] {
  const from = player.position;
  const { position, passedStart } = advance(from, steps);
  player.position = position;

  const events: GameEvent[] = [{ type: "moved", playerId: player.id, from, to: position, steps }];
  if (passedStart) events.push(...transfer(draft, "bank", player.id, PASS_START_BONUS, "passedStart"));
  return events;
}

/** Move forward to a tile (a full lap if already on it), with the Start bonus. */
export function moveForwardTo(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const steps = (tileIndex - player.position + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;
  return moveForward(draft, player, steps);
}

/** Move a player back. Never pays the Start bonus. Changes `player` in place. */
export function moveBack(player: Player, steps: number): GameEvent[] {
  const from = player.position;
  player.position = (((from - steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  return [{ type: "moved", playerId: player.id, from, to: player.position, steps: -steps }];
}
