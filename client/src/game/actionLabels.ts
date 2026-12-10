/**
 * Words for the action buttons and the jail prompt. Which actions exist comes
 * from the engine (`availableActions`); this only names them.
 */
import {
  BOARD,
  JAIL_FINE,
  MAX_DOUBLES,
  MAX_JAIL_ROLLS,
  availableActions,
  bankruptcyCreditor,
  canRaiseMoney,
  getCurrentPlayer,
  isOwnable,
  mustPayFirst,
  taxChoices,
  type GameState,
  type Player,
  type TurnActionType,
} from "@game/shared";
import { owedText } from "./debtText.js";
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
      // With auctions on, a tile nobody buys is auctioned: there is no "leave it".
      return state.settings.auctions ? "🔨 Auction it" : "Don’t buy";
    case "payJailFine":
      return `Pay ${formatMoney(JAIL_FINE)} fine`;
    case "useJailCard":
      return "Use jail card";
    case "endTurn":
      return "End turn";
    case "declareBankruptcy":
      return "Declare bankruptcy";
    case "payTaxFlat": {
      const choices = taxChoices(state, getCurrentPlayer(state));
      return choices ? `Pay ${formatMoney(choices.flat)}` : "Pay the tax";
    }
    case "payTaxPercent": {
      const choices = taxChoices(state, getCurrentPlayer(state));
      // No amount: players judge from what they remember receiving (see TaxInfo).
      return choices ? `Pay ${choices.rate}% of income` : "Pay the percent";
    }
  }
}

/** What a jailed player can do, shown above the jail buttons. */
export function jailPrompt(player: Player): string {
  const attempt = jailAttempt(player);
  if (attempt < MAX_JAIL_ROLLS) {
    return `Attempt ${attempt} of ${MAX_JAIL_ROLLS}: roll doubles to get out, or pay the fine and end your turn.`;
  }
  return (
    `Last try (${attempt} of ${MAX_JAIL_ROLLS}): if it isn't doubles, ` +
    `you must pay the ${formatMoney(JAIL_FINE)} fine, and your turn ends.`
  );
}

/** What a player who owes can do about it, shown while the game waits for the money. */
function debtStep(state: GameState, player: Player): string {
  const owed = `You owe ${owedText(state, player.id)}`;
  // After a third failed roll the fine keeps the player in jail.
  const jail = player.jailTurns >= MAX_JAIL_ROLLS ? "You stay in jail until the fine is paid. " : "";
  if (!canRaiseMoney(state, player)) {
    return `${jail}${owed} and have nothing left to sell or mortgage. Trade for the money, or declare bankruptcy.`;
  }
  const how = "Click your properties to sell houses or mortgage";
  // Owing a player, bankruptcy waits until there is nothing left.
  return bankruptcyCreditor(state, player.id)
    ? `${jail}${owed}. ${how}, or trade, before you play on.`
    : `${jail}${owed}. ${how}, trade, or declare bankruptcy.`;
}

/**
 * The turn buttons a player's debt holds back: what the engine would offer them
 * if they owed nothing, and doesn't now. The screen shows them faded.
 */
export function blockedByDebt(state: GameState, available: readonly TurnActionType[]): TurnActionType[] {
  const player = getCurrentPlayer(state);
  if (!mustPayFirst(state, player.id)) return [];
  const free = availableActions({ ...state, debts: [] }, player.id);
  const jailChoice = player.inJail && state.turn.stage.type === "awaitingRoll";
  return (["roll", "payJailFine", "useJailCard", "endTurn"] as const).filter(
    (type) =>
      !available.includes(type) &&
      // A debtor has no cash for the fine, but the jail choices are shown whole.
      (free.includes(type) || (type === "payJailFine" && jailChoice)),
  );
}

/**
 * One line saying what the current player should do next, read from the
 * engine's state (what it is waiting for). Shown under the action buttons.
 */
export function nextStep(state: GameState): string {
  const player = getCurrentPlayer(state);
  const { stage, doublesCount } = state.turn;
  // The winner is left as the current player.
  if (state.status === "finished") return `${player.name} wins the game!`;
  if (mustPayFirst(state, player.id)) return debtStep(state, player);
  switch (stage.type) {
    case "awaitingBuyDecision": {
      const tile = BOARD[stage.tileIndex];
      return state.settings.auctions
        ? `Buy ${tile?.name ?? "this tile"}, or put it up for auction.`
        : `Buy ${tile?.name ?? "this tile"}, or leave it.`;
    }
    case "auction": {
      const tile = BOARD[stage.tileIndex]?.name ?? "this tile";
      const leader = state.players.find((p) => p.id === stage.highBidderId);
      return leader
        ? `Auction for ${tile}: ${leader.name} leads with ${formatMoney(stage.highBid)}.`
        : `Auction for ${tile}: no bids yet.`;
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
      return (
        `${tile.name}: pay ${formatMoney(choices.flat)}, or ${choices.rate}% of what you received ` +
        "since your last turn. Think back: which costs less?"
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

/**
 * How the Income Tax percent is worked out, for the ⓘ panel. It never gives
 * the player's own income or the amount: they judge from memory.
 */
export function taxInfoLines(flat: number, rate: number): { icon: string; text: string }[] {
  const breakEven = Math.round((flat * 100) / rate);
  return [
    { icon: "🧮", text: `${rate}% of all the money you received since the end of your last turn.` },
    {
      icon: "➕",
      text: "Counts: the Start bonus, rent paid to you (also during other players' turns), card money, the Holiday pot, houses you sold and cash you got in a trade.",
    },
    { icon: "🏁", text: "Before your first turn ends, it also counts your starting money: you earned it at the start. After that it is yours, and money you hold is never taxed." },
    { icon: "➖", text: "Doesn't count: mortgage money, and anything you spent." },
    {
      icon: "⚖️",
      text: `${rate}% costs less than ${formatMoney(flat)} if you received less than ${formatMoney(breakEven)}.`,
    },
  ];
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
