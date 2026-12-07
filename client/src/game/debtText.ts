/** Words for what a player owes. The amounts are the engine's (`state.debts`). */
import type { GameState, PlayerId } from "@game/shared";
import { formatMoney } from "./format.js";

/** "$30 to Ann", or "$30 to Ann and $50 to the bank"; null when nothing is owed. */
export function owedText(state: GameState, playerId: PlayerId): string | null {
  const totals = new Map<string, number>();
  for (const debt of state.debts) {
    if (debt.from === playerId) totals.set(debt.to, (totals.get(debt.to) ?? 0) + debt.amount);
  }
  const parts = [...totals].map(([to, amount]) => {
    const who = to === "bank" ? "the bank" : to === "pot" ? "the Holiday pot" : state.players.find((p) => p.id === to)?.name ?? "someone";
    return `${formatMoney(amount)} to ${who}`;
  });
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
