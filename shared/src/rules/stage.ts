import type { GameState, Player, TurnStage } from "../types.js";

/**
 * What the turn waits for once the current move is fully dealt with:
 * another roll after doubles, otherwise the end of the turn.
 */
export function stageAfterMove(draft: GameState, player: Player): TurnStage {
  return draft.turn.rollAgain && !player.inJail ? { type: "awaitingRoll" } : { type: "awaitingEndTurn" };
}
