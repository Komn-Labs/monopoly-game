import type { GameEvent } from "../actions.js";
import type { GameState } from "../types.js";
import { endByTurnLimit, recordChances, turnLimit } from "./winning.js";

/** Index of the next player still in the game, after the current one. */
export function nextActivePlayerIndex(state: GameState): number {
  const count = state.players.length;
  for (let step = 1; step <= count; step++) {
    const index = (state.currentPlayerIndex + step) % count;
    if (!state.players[index]?.bankrupt) return index;
  }
  return state.currentPlayerIndex;
}

/**
 * Pass the turn to the next player still in the game, skipping (once) anyone
 * on holiday, and start a new round of income for the player whose turn
 * ended. When this was the game's last turn (the turn limit), the game ends
 * instead and the richest player wins. Changes `state` in place.
 */
export function endTurn(state: GameState): GameEvent[] {
  if (state.turn.number >= turnLimit(state)) return endByTurnLimit(state);
  const events: GameEvent[] = [];
  // A new round of income starts for the player whose turn ends.
  state.players[state.currentPlayerIndex]!.incomeThisRound = 0;
  state.currentPlayerIndex = nextActivePlayerIndex(state);
  // Each skip clears a flag, so this ends.
  for (let player = state.players[state.currentPlayerIndex]!; player.onHoliday; ) {
    player.onHoliday = false;
    events.push({ type: "turnSkipped", playerId: player.id });
    state.currentPlayerIndex = nextActivePlayerIndex(state);
    player = state.players[state.currentPlayerIndex]!;
  }
  state.turn = {
    number: state.turn.number + 1,
    doublesCount: 0,
    lastRoll: null,
    rollAgain: false,
    stage: { type: "awaitingRoll" },
  };
  recordChances(state);
  const next = state.players[state.currentPlayerIndex]!;
  return [...events, { type: "turnStarted", playerId: next.id, turnNumber: state.turn.number }];
}
