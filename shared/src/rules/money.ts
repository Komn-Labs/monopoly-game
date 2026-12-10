import type { Account, GameEvent, PaymentReason } from "../actions.js";
import type { Debt, GameState, Player } from "../types.js";

/**
 * Move money between accounts and describe it with a `payment` event. Every
 * cash change in the engine goes through here, so none can go unrecorded.
 *
 * A player never goes below $0: they pay what they have and the rest becomes a
 * debt (`debtOwed`). Money a debtor receives goes to their debts at once.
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
  const payer = draft.players.find((p) => p.id === from);
  const paid = payer ? Math.min(amount, Math.max(0, payer.cash)) : amount;
  const events: GameEvent[] = [];
  if (paid > 0) events.push(move(draft, { from, to, amount: paid, reason, tileIndex }));
  if (payer && paid < amount) {
    const debt: Debt = { from: payer.id, to, amount: amount - paid, reason, ...(tileIndex !== undefined && { tileIndex }) };
    draft.debts.push(debt);
    events.push({ type: "debtOwed", ...debt });
  }
  if (paid > 0) events.push(...payDebts(draft, to));
  return events;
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

/**
 * Use the cash a debtor now has on their debts, oldest first. Whoever is paid
 * may owe money too, and pays it on from what they got.
 */
function payDebts(draft: GameState, account: Account): GameEvent[] {
  const player = draft.players.find((p) => p.id === account);
  if (!player) return [];
  const events: GameEvent[] = [];
  while (player.cash > 0) {
    const debt = draft.debts.find((d) => d.from === player.id);
    if (!debt) break;
    const amount = Math.min(player.cash, debt.amount);
    debt.amount -= amount;
    if (debt.amount === 0) draft.debts.splice(draft.debts.indexOf(debt), 1);
    const { from, to, reason, tileIndex } = debt;
    events.push({ ...move(draft, { from, to, amount, reason, tileIndex }), debt: true });
    events.push(...payDebts(draft, to));
  }
  return events;
}

interface Move {
  from: Account;
  to: Account;
  amount: number;
  reason: PaymentReason;
  tileIndex?: number;
}

/** Hand the money over and say so. */
function move(draft: GameState, { from, to, amount, reason, tileIndex }: Move): Extract<GameEvent, { type: "payment" }> {
  adjust(draft, from, -amount);
  adjust(draft, to, amount);
  // A mortgage is a loan, so it isn't income. Cash received in a trade is (decided 10 December).
  if (reason !== "mortgage") countIncome(draft, to, amount);
  return { type: "payment", from, to, amount, reason, ...(tileIndex !== undefined && { tileIndex }) };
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
