/** Words for what a player owes. The facts are the engine's. */
import type { GameState, PlayerId } from "@game/shared";
import { formatMoney } from "./format.js";
import { potName } from "./words.js";

/** "$30 to Ann", or "$30 to Ann and $50 to the bank"; null when nothing is owed. */
export function owedText(state: Pick<GameState, "players" | "debts" | "settings">, playerId: PlayerId): string | null {
  const totals = new Map<string, number>();
  for (const debt of state.debts) {
    if (debt.from === playerId) totals.set(debt.to, (totals.get(debt.to) ?? 0) + debt.amount);
  }
  const parts = [...totals].map(([to, amount]) => {
    const who = to === "bank" ? "the bank" : to === "pot" ? potName(state) : state.players.find((p) => p.id === to)?.name ?? "someone";
    return `${formatMoney(amount)} to ${who}`;
  });
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
