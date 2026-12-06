import type { GameEvent } from "../actions.js";
import { BOARD, type TaxTile } from "../board.js";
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

/** `percent` of `cash`, rounded down; nothing on $0 or less. */
export function percentTax(cash: number, percent: number): number {
  return Math.max(0, Math.floor((cash * percent) / 100));
}

/** The two amounts the player can choose between on a tax tile with a percent. */
export function taxChoices(state: GameState, player: Player): { flat: number; percent: number } | null {
  const tile = pendingTax(state);
  if (!tile || tile.percent === undefined) return null;
  return { flat: tile.amount, percent: percentTax(player.cash, tile.percent) };
}

/** Pay the pending tax the chosen way. Changes `draft` and `player` in place. */
export function payChosenTax(draft: GameState, player: Player, choice: "flat" | "percent"): GameEvent[] {
  const tile = pendingTax(draft)!;
  const amount = choice === "flat" ? tile.amount : percentTax(player.cash, tile.percent ?? 0);
  draft.turn.stage = stageAfterMove(draft, player);
  return payFee(draft, player, amount, "tax", tile.index);
}

/**
 * On landing on Holiday: collect the pot (when that setting is on), and the
 * player's next turn is skipped. A holiday ends the turn, even after doubles.
 */
export function landOnHoliday(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const events = draft.settings.holidayPot
    ? transfer(draft, "pot", player.id, draft.holidayPot, "holidayPot", tileIndex)
    : [];
  player.onHoliday = true;
  draft.turn.rollAgain = false;
  draft.turn.stage = { type: "awaitingEndTurn" };
  return [...events, { type: "wentOnHoliday", playerId: player.id }];
}
