/**
 * Words for the action buttons and the jail prompt. Which actions exist comes
 * from the engine (`availableActions`); this only names them.
 */
import {
  BOARD,
  JAIL_FINE,
  MAX_JAIL_ROLLS,
  getCurrentPlayer,
  isOwnable,
  type GameActionType,
  type GameState,
  type Player,
} from "@game/shared";
import { formatMoney } from "./format.js";

/** Which roll for doubles a jailed player is on next (1 to MAX_JAIL_ROLLS). */
export function jailAttempt(player: Player): number {
  // jailTurns counts failed rolls, so the next roll is attempt jailTurns + 1.
  return Math.min(player.jailTurns + 1, MAX_JAIL_ROLLS);
}

/** Button text for an action, as the current player would take it now. */
export function actionLabel(type: GameActionType, state: GameState): string {
  switch (type) {
    case "roll":
      return getCurrentPlayer(state).inJail ? "Roll for doubles" : "Roll dice";
    case "buy": {
      const { stage } = state.turn;
      const tile = stage.type === "awaitingBuyDecision" ? BOARD[stage.tileIndex] : undefined;
      return tile && isOwnable(tile) ? `Buy for ${formatMoney(tile.price)}` : "Buy";
    }
    case "decline":
      return "Don’t buy";
    case "payJailFine":
      return `Pay ${formatMoney(JAIL_FINE)} fine`;
    case "useJailCard":
      return "Use jail card";
    case "endTurn":
      return "End turn";
  }
}

/** What a jailed player can do, shown above the jail buttons. */
export function jailPrompt(player: Player): string {
  const attempt = jailAttempt(player);
  if (attempt < MAX_JAIL_ROLLS) {
    return `Attempt ${attempt} of ${MAX_JAIL_ROLLS}: roll doubles to get out, or pay the fine first.`;
  }
  return (
    `Last try (${attempt} of ${MAX_JAIL_ROLLS}): if it isn't doubles, ` +
    `you pay the ${formatMoney(JAIL_FINE)} fine and move anyway.`
  );
}
