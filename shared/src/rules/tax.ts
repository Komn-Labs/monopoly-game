import type { GameEvent } from "../actions.js";
import { BOARD, type TaxTile } from "../board.js";
import { isDoubles } from "../movement.js";
import type { GameState, Player } from "../types.js";
import { payFee, transfer } from "./money.js";
import { stageAfterMove } from "./stage.js";

/**
 * On landing on a tax tile: pay a flat tax straight away, or, on a tile with
 * a percent (Income Tax), wait for the player to choose. Changes `draft` in place.
 */
export function landOnTax(draft: GameState, player: Player, tile: TaxTile): GameEvent[] {
  if (tile.percent === undefined) return payFee(draft, player, tile.amount, "tax", tile.index);
  draft.turn.stage = { type: "awaitingTaxChoice", tileIndex: tile.index };
  return [];
}

/** The tax tile the current player is choosing how to pay, if any. */
export function pendingTax(state: GameState): TaxTile | null {
  const { stage } = state.turn;
  if (stage.type !== "awaitingTaxChoice") return null;
  const tile = BOARD[stage.tileIndex];
  return tile?.type === "tax" ? tile : null;
}

/** `percent` of `income`, rounded down; nothing on $0 or less. */
export function percentTax(income: number, percent: number): number {
  return Math.max(0, Math.floor((income * percent) / 100));
}

/** The choice on a tax tile with a percent: the flat amount, or the percent of the player's income this round. */
export function taxChoices(
  state: GameState,
  player: Player,
): { flat: number; percent: number; rate: number; income: number } | null {
  const tile = pendingTax(state);
  if (!tile || tile.percent === undefined) return null;
  const income = player.incomeThisRound ?? 0;
  return { flat: tile.amount, percent: percentTax(income, tile.percent), rate: tile.percent, income };
}

/** Pay the pending tax the chosen way. Changes `draft` and `player` in place. */
export function payChosenTax(draft: GameState, player: Player, choice: "flat" | "percent"): GameEvent[] {
  const tile = pendingTax(draft)!;
  const amount = choice === "flat" ? tile.amount : percentTax(player.incomeThisRound ?? 0, tile.percent ?? 0);
  draft.turn.stage = stageAfterMove(draft, player);
  return payFee(draft, player, amount, "tax", tile.index);
}

/**
 * On landing on Holiday: collect the pot (when that setting is on) and the
 * turn ends. Arriving with doubles only cancels the extra roll; otherwise the
 * player also misses their next turn.
 */
export function landOnHoliday(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const events = draft.settings.holidayPot
    ? transfer(draft, "pot", player.id, draft.holidayPot, "holidayPot", tileIndex)
    : [];
  const { lastRoll } = draft.turn;
  const missesNextTurn = !(lastRoll && isDoubles(lastRoll));
  player.onHoliday = missesNextTurn;
  draft.turn.rollAgain = false;
  draft.turn.stage = { type: "awaitingEndTurn" };
  return [...events, { type: "wentOnHoliday", playerId: player.id, missesNextTurn }];
}
