import type { GameEvent } from "../actions.js";
import type { GameState } from "../types.js";

/** Index of the next player still in the game, after the current one. */
export function nextActivePlayerIndex(state: GameState): number {
  const count = state.players.length;
  for (let step = 1; step <= count; step++) {
    const index = (state.currentPlayerIndex + step) % count;
    if (!state.players[index]?.bankrupt) return index;
  }
  return state.currentPlayerIndex;
}

/** Pass the turn to the next player still in the game. Changes `state` in place. */
export function endTurn(state: GameState): GameEvent[] {
  state.currentPlayerIndex = nextActivePlayerIndex(state);
  state.turn = {
    number: state.turn.number + 1,
    doublesCount: 0,
    lastRoll: null,
    rollAgain: false,
    stage: { type: "awaitingRoll" },
  };
  const next = state.players[state.currentPlayerIndex]!;
  return [{ type: "turnStarted", playerId: next.id, turnNumber: state.turn.number }];
}
