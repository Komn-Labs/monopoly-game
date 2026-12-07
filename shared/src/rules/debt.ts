/**
 * Debts: what a player who couldn't pay still owes, and when the turn waits
 * for them to raise it. The money itself is handled in `money.ts`.
 */
import { BOARD } from "../board.js";
import type { GameState, PlayerId } from "../types.js";
import { checkSellBuilding } from "./building.js";
import { checkMortgage } from "./mortgage.js";

/** Everything `playerId` still owes (0 when nothing). */
export function amountOwed(state: GameState, playerId: PlayerId): number {
  return state.debts.reduce((sum, debt) => (debt.from === playerId ? sum + debt.amount : sum), 0);
}

/**
 * Whether the turn waits for `playerId` to raise money: it is their turn, they
 * owe, and they still have a building to sell or a tile to mortgage.
 *
 * Until bankruptcy arrives (step 5.2) a debtor with nothing left to sell or
 * mortgage plays on, still owing: otherwise the game could never move again.
 */
export function mustPayFirst(state: GameState, playerId: PlayerId): boolean {
  const player = state.players[state.currentPlayerIndex];
  if (!player || player.id !== playerId || amountOwed(state, playerId) === 0) return false;
  return BOARD.some(
    (tile) => checkSellBuilding(state, player, tile.index) === null || checkMortgage(state, player, tile.index) === null,
  );
}
