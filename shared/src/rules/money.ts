import type { Account, GameEvent, PaymentReason } from "../actions.js";
import type { GameState, Player } from "../types.js";

/**
 * Move money between accounts and describe it with a `payment` event. Every
 * cash change in the engine goes through here, so none can go unrecorded.
 * Cash may go below $0: settling debts arrives in Phase 5.
 * Changes `draft` in place. A zero amount changes nothing and returns no event.
 */
export function transfer(
  draft: GameState,
  from: Account,
  to: Account,
  amount: number,
  reason: PaymentReason,
  tileIndex?: number,
): GameEvent[] {
  if (amount === 0) return [];
  adjust(draft, from, -amount);
  adjust(draft, to, amount);
  // A mortgage is a loan and a trade is a swap: neither is income.
  if (reason !== "mortgage" && reason !== "trade") countIncome(draft, to, amount);
  return [{ type: "payment", from, to, amount, reason, ...(tileIndex !== undefined && { tileIndex }) }];
}

/** Pay a fee (tax, fine, card): to the Holiday pot when that setting is on, else the bank. */
export function payFee(
  draft: GameState,
  player: Player,
  amount: number,
  reason: PaymentReason,
  tileIndex?: number,
): GameEvent[] {
  const to = draft.settings.holidayPot ? "pot" : "bank";
  return transfer(draft, player.id, to, amount, reason, tileIndex);
}

/** Add money received to the player's income this round (for Income Tax). */
function countIncome(draft: GameState, account: Account, amount: number): void {
  const player = draft.players.find((p) => p.id === account);
  // Games saved before 3.7 have no income count yet.
  if (player) player.incomeThisRound = (player.incomeThisRound ?? 0) + amount;
}

function adjust(draft: GameState, account: Account, delta: number): void {
  if (account === "bank") return; // The bank has unlimited money.
  if (account === "pot") {
    draft.holidayPot += delta;
    return;
  }
  const player = draft.players.find((p) => p.id === account);
  if (!player) throw new Error(`No player "${account}" to pay or charge`);
  player.cash += delta;
}
