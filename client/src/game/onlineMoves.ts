/**
 * What a browser does with each move the server sends: apply it with the
 * engine, in order. Kept apart from the hook so it can be tested without a
 * server or a page.
 */
import { applyMove, type GameEvent, type GameState, type Move, type PlayerId } from "@game/shared";

/** The game this browser has worked out from the room's moves so far. */
export interface Truth {
  state: GameState;
  /** The `seq` of the last move applied (0 before the first). */
  seq: number;
}

export type Received =
  /** The rules allowed it: the new game, and the events to play. */
  | { kind: "applied"; truth: Truth; events: GameEvent[] }
  /** The rules refused it, here and in every other browser: the game is unchanged. The server no longer sends such moves, but a game begun before that has them. */
  | { kind: "refused"; truth: Truth; reason: string; mine: boolean }
  /** A move is missing or came twice: this browser can no longer follow the game. */
  | { kind: "outOfStep"; message: string };

export function receiveMove(truth: Truth, move: Move, me: PlayerId | null): Received {
  if (move.seq !== truth.seq + 1) {
    return { kind: "outOfStep", message: `Move ${move.seq} arrived after move ${truth.seq}` };
  }
  const result = applyMove(truth.state, move);
  if (!result.ok) return { kind: "refused", truth: { ...truth, seq: move.seq }, reason: result.reason, mine: move.playerId === me };
  return { kind: "applied", truth: { state: result.state, seq: move.seq }, events: result.events };
}
