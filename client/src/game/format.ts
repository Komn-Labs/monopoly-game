import { formatMoney, type Themed } from "@game/shared";

/** A change in money, always signed: +$200, −$14. */
export function formatChange(amount: number, game: Themed): string {
  return amount >= 0 ? `+${formatMoney(amount, game)}` : formatMoney(amount, game);
}
