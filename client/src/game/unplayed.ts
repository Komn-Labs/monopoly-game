import type { GameEvent, GameState } from "@game/shared";

/** A move as playback holds it: its events, and the game once it is made. */
export interface HeldMove {
  events: readonly GameEvent[];
  after: GameState;
}

/** The same, with events that can be handed on. */
export interface MoveToShow {
  events: GameEvent[];
  after: GameState;
}

/**
 * What a screen was still to show when it must jump to the end instead (13.4): the rest of the move being
 * played (the events not yet in the log) and every move waiting behind it, oldest first, so the log and the
 * news miss none of them.
 */
export function unplayed(inflight: HeldMove | null, logged: number, queued: readonly HeldMove[]): MoveToShow[] {
  const rest = inflight ? [{ events: inflight.events.slice(logged), after: inflight.after }] : [];
  return [...rest, ...queued.map(({ events, after }) => ({ events: [...events], after }))];
}
