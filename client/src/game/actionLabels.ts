/**
 * Words for the action buttons and the jail prompt. Which actions exist comes
 * from the engine (`availableActions`); this only names them.
 */
import {
  BOARD,
  JAIL_FINE,
  MAX_DOUBLES,
  MAX_JAIL_ROLLS,
  getCurrentPlayer,
  isOwnable,
  taxChoices,
  type GameState,
  type Player,
  type TurnActionType,
} from "@game/shared";
import { formatMoney } from "./format.js";

/** Which roll for doubles a jailed player is on next (1 to MAX_JAIL_ROLLS). */
export function jailAttempt(player: Player): number {
  // jailTurns counts failed rolls, so the next roll is attempt jailTurns + 1.
  return Math.min(player.jailTurns + 1, MAX_JAIL_ROLLS);
}

/** Button text for an action, as the current player would take it now. */
export function actionLabel(type: TurnActionType, state: GameState): string {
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
    case "payTaxFlat": {
      const choices = taxChoices(state, getCurrentPlayer(state));
      return choices ? `Pay ${formatMoney(choices.flat)}` : "Pay the tax";
    }
    case "payTaxPercent": {
      const choices = taxChoices(state, getCurrentPlayer(state));
      return choices ? `Pay ${choices.rate}% of income (${formatMoney(choices.percent)})` : "Pay the percent";
    }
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

/**
 * One line saying what the current player should do next, read from the
 * engine's state (what it is waiting for). Shown under the action buttons.
 */
export function nextStep(state: GameState): string {
  const player = getCurrentPlayer(state);
  const { stage, doublesCount } = state.turn;
  switch (stage.type) {
    case "awaitingBuyDecision": {
      const tile = BOARD[stage.tileIndex];
      return `Buy ${tile?.name ?? "this tile"}, or leave it.`;
    }
    case "awaitingRoll":
      if (player.inJail) return jailPrompt(player);
      if (doublesCount === MAX_DOUBLES - 1) {
        return `Doubles again! Roll again. A ${ordinal(MAX_DOUBLES)} double in a row sends you to jail.`;
      }
      if (doublesCount > 0) return "Doubles! Roll again.";
      return "Roll the dice to move.";
    case "awaitingTaxChoice": {
      const tile = BOARD[stage.tileIndex];
      const choices = taxChoices(state, player);
      if (!tile || tile.type !== "tax" || !choices) return "Pay the tax.";
      const cheaper =
        choices.percent < choices.flat
          ? `${choices.rate}% is cheaper`
          : choices.percent > choices.flat
            ? `${formatMoney(choices.flat)} is cheaper`
            : "both cost the same";
      return (
        `${tile.name}: pay ${formatMoney(choices.flat)}, or ${choices.rate}% of the ${formatMoney(choices.income)} ` +
        `you received since your last turn (${formatMoney(choices.percent)}); ${cheaper}.`
      );
    }
    case "awaitingEndTurn":
      if (player.inJail) return "You're in jail now. End your turn.";
      if (player.onHoliday) return "You're on holiday: your next turn is skipped. End your turn.";
      const roll = state.turn.lastRoll;
      if (BOARD[player.position]?.type === "holiday" && roll && roll[0] === roll[1]) {
        return "Holiday: your doubles are cancelled, but you don't miss a turn. End your turn.";
      }
      return "Your move is done. End your turn.";
  }
}

const ordinal = (n: number) => (n === 2 ? "second" : n === 3 ? "third" : `${n}th`);

/**
 * The action the Space key takes: rolling or ending the turn, when that is
 * on offer. Never in jail, where the player should choose deliberately.
 */
export function shortcutAction(state: GameState, available: readonly TurnActionType[]): TurnActionType | null {
  if (getCurrentPlayer(state).inJail && state.turn.stage.type === "awaitingRoll") return null;
  if (available.includes("roll")) return "roll";
  if (available.includes("endTurn")) return "endTurn";
  return null;
}
