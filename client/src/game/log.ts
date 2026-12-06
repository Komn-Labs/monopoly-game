/**
 * The game log: one entry per event worth telling, newest first. Pure, so it
 * can be tested; the hook adds entries as events play and saves the list.
 */
import type { GameEvent, GameState } from "@game/shared";
import { describeEvent } from "./describeEvent.js";

export interface LogEntry {
  id: number;
  text: string;
  /** The colour of the player the entry is about (grey if none). */
  color: string;
  /** Set on the entry that starts a turn, which the log shows as a heading. */
  turn?: number;
}

/** How many entries the log keeps. */
export const MAX_LOG = 200;
const NO_PLAYER = "#9aa1b2";

/** The log entry for an event, or null for events another entry already tells. */
export function logEntry(event: GameEvent, state: GameState, id: number): LogEntry | null {
  const described = describeEvent(event, state);
  if (!described) return null;
  const color = state.players.find((p) => p.id === described.playerId)?.color ?? NO_PLAYER;
  return { id, text: described.text, color, ...(event.type === "turnStarted" && { turn: event.turnNumber }) };
}

/** The log with `entry` added at the top, keeping at most `max` entries. */
export function addToLog(log: readonly LogEntry[], entry: LogEntry, max = MAX_LOG): LogEntry[] {
  return [entry, ...log].slice(0, max);
}

/** A new game's log: the first turn's heading. */
export function startingLog(state: GameState): LogEntry[] {
  const first = state.players[state.currentPlayerIndex];
  if (!first) return [];
  const entry = logEntry({ type: "turnStarted", playerId: first.id, turnNumber: state.turn.number }, state, 1);
  return entry ? [entry] : [];
}

/** A saved log, checked; anything unreadable gives an empty log (the game still loads). */
export function parseLog(value: unknown): LogEntry[] {
  if (!Array.isArray(value)) return [];
  const valid = value.every(
    (e) =>
      typeof e === "object" &&
      e !== null &&
      typeof e.id === "number" &&
      typeof e.text === "string" &&
      typeof e.color === "string" &&
      (e.turn === undefined || typeof e.turn === "number"),
  );
  return valid ? (value as LogEntry[]).slice(0, MAX_LOG) : [];
}
