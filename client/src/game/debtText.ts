/** Words for what a player owes, and for leaving the game. The facts are the engine's. */
import { bankruptcyCreditor, type GameState, type PlayerId } from "@game/shared";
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

/** The question asked before a player declares bankruptcy: what happens to their property. */
export function bankruptcyQuestion(state: GameState, playerId: PlayerId): string {
  const name = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? "someone";
  const creditor = bankruptcyCreditor(state, playerId);
  const property = creditor
    ? `${name(creditor)} gets all your properties, mortgages and all.`
    : "Your properties go back to the bank.";
  return `Declare bankruptcy? ${name(playerId)} leaves the game. ${property} This can't be undone.`;
}
