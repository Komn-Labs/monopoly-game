/**
 * Debts: what a player who couldn't pay still owes, when the turn waits for
 * them, and who is first in line if they go bankrupt. The money itself is
 * handled in `money.ts`; leaving the game in `bankruptcy.ts`.
 */
import { BOARD } from "../board.js";
import type { GameState, Player, PlayerId } from "../types.js";
import { checkSellBuilding } from "./building.js";
import { checkMortgage } from "./mortgage.js";

/** Everything `playerId` still owes (0 when nothing). */
export function amountOwed(state: GameState, playerId: PlayerId): number {
  return state.debts.reduce((sum, debt) => (debt.from === playerId ? sum + debt.amount : sum), 0);
}

/** Whether `player` still has a building to sell or a tile to mortgage. */
export function canRaiseMoney(state: GameState, player: Player): boolean {
  return BOARD.some(
    (tile) => checkSellBuilding(state, player, tile.index) === null || checkMortgage(state, player, tile.index) === null,
  );
}

/**
 * Whether the turn waits for `playerId`'s debt: it is their turn and they owe.
 * They raise the money, or declare bankruptcy, before anything else.
 */
export function mustPayFirst(state: GameState, playerId: PlayerId): boolean {
  return state.players[state.currentPlayerIndex]?.id === playerId && amountOwed(state, playerId) > 0;
}

/**
 * Who gets `playerId`'s property if they go bankrupt now: the player they owe
 * (with several, the one owed longest, who is next to be paid), or null for
 * the bank when they owe no player.
 */
export function bankruptcyCreditor(state: GameState, playerId: PlayerId): PlayerId | null {
  const debt = state.debts.find((d) => d.from === playerId && d.to !== "bank" && d.to !== "pot");
  return debt ? debt.to : null;
}
