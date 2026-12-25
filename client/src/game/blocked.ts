/**
 * Players this player has blocked (SPEC.md Part 2, C4): their messages are not
 * shown and their voice is not played, on this browser only; nobody is told. A
 * player is known by their seat's id, which no other seat ever has, so the list
 * needs no room. It is kept for a reload or a return to the seat.
 */
import type { ChatMessage, PlayerId, Seat } from "@game/shared";
import type { SessionStorage } from "./onlineSession.js";

export const BLOCKED_KEY = "boardgame.online.blocked";
/** The latest are kept: older ones were in games long over. */
export const MOST_BLOCKED = 50;

export function loadBlocked(store: SessionStorage | null): ReadonlySet<PlayerId> {
  try {
    const found: unknown = JSON.parse(store?.getItem(BLOCKED_KEY) ?? "[]");
    return new Set(Array.isArray(found) ? found.filter((id): id is PlayerId => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveBlocked(store: SessionStorage | null, blocked: ReadonlySet<PlayerId>): void {
  try {
    store?.setItem(BLOCKED_KEY, JSON.stringify([...blocked].slice(-MOST_BLOCKED)));
  } catch {
    // Full or off: the block still holds until the page is closed.
  }
}

export function withBlocked(blocked: ReadonlySet<PlayerId>, id: PlayerId, on: boolean): ReadonlySet<PlayerId> {
  const next = new Set(blocked);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** The chat as this player sees it. */
export const withoutBlocked = (messages: readonly ChatMessage[], blocked: ReadonlySet<PlayerId>, me: PlayerId | null): readonly ChatMessage[] =>
  blocked.size === 0 ? messages : messages.filter((message) => message.from === me || !blocked.has(message.from));

/** Someone this player can block or report. */
export interface Stranger {
  id: PlayerId;
  name: string;
}

/** The other people here, never bots, and those who wrote something and left. */
export function strangers(seats: readonly Seat[], messages: readonly ChatMessage[], me: PlayerId | null): Stranger[] {
  const found = new Map(messages.map((message) => [message.from, message.name]));
  for (const seat of seats) {
    if (seat.bot) found.delete(seat.id);
    else found.set(seat.id, seat.name);
  }
  if (me !== null) found.delete(me);
  return [...found].map(([id, name]) => ({ id, name }));
}
