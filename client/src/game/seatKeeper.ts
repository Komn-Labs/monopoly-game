/**
 * Getting back a seat whose tab was closed (issue #219).
 *
 * `sessionStorage` (onlineSession.ts) goes with the tab, so a closed tab, or a
 * phone that closes its browser, lost the seat. Each seat is now also kept in
 * `localStorage`, for a while, and the home page offers it again: "Go back to
 * your game". The player has to ask for it. Nothing takes a seat by itself,
 * so a second tab opened for a second player is still a second player.
 *
 * What keeps this honest:
 * - The token is the seat's secret, given by the server only to the seat's own
 *   player, and the server checks it on every return (`room:rejoin`, with a
 *   limit on wrong guesses). A copy of it here lets nobody do more than
 *   the tab it came from could.
 * - A game has no hidden information (dice and cards come from the server's
 *   random values, every browser replays the same moves), so nothing kept here
 *   is a secret of the game.
 * - A seat is offered only if no open tab holds it (`SeatLocks`), so one seat is
 *   never played from two tabs by accident. The server is the backstop: a
 *   seat taken from a second place tells the first (`seat:replaced`).
 * - A kept seat is forgotten after `KEPT_MS`, when the player leaves, and when the
 *   server says the seat or room is gone.
 *
 * Pure apart from the storage and lock manager it is given, so it is tested
 * without a page.
 */
import { isSession, type Session, type SessionStorage } from "./onlineSession.js";

export const KEPT_KEY = "boardgame.online.kept";

/**
 * How long a seat is offered after the tab was last used. The longest the server
 * keeps a room that nobody is connected to (`EMPTY_ROOM_MS`); a seat it has given
 * up earlier is refused when the player asks, with the usual explanation.
 */
export const KEPT_MS = 10 * 60_000;

/** Seats kept at once: a browser with more is a browser with old ones. */
const MAX_KEPT = 4;

/** A seat kept for later, and when it was last used. */
export interface KeptSeat {
  session: Session;
  savedAt: number;
}

const isKept = (value: unknown): value is KeptSeat =>
  typeof value === "object" && value !== null && typeof (value as KeptSeat).savedAt === "number" && isSession((value as KeptSeat).session);

const sameSeat = (a: Session, code: string, seatId: string): boolean => a.room.code === code && a.seatId === seatId;

function read(storage: SessionStorage): KeptSeat[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(KEPT_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(isKept) : [];
  } catch {
    return [];
  }
}

function write(storage: SessionStorage, kept: KeptSeat[]): void {
  try {
    if (kept.length === 0) storage.removeItem(KEPT_KEY);
    else storage.setItem(KEPT_KEY, JSON.stringify(kept));
  } catch {
    // Storage full or turned off: the game goes on; only coming back after closing the tab is lost.
  }
}

/** When this seat was last kept here (this page was last used), however long ago; null if it isn't kept. */
export function keptAt(storage: SessionStorage, code: string, seatId: string): number | null {
  return read(storage).find((kept) => sameSeat(kept.session, code, seatId))?.savedAt ?? null;
}

/** Keeps (or renews) this seat, newest first. */
export function keepSeat(storage: SessionStorage, session: Session, now: number): void {
  const others = read(storage).filter((kept) => !sameSeat(kept.session, session.room.code, session.seatId) && now - kept.savedAt <= KEPT_MS);
  write(storage, [{ session, savedAt: now }, ...others].slice(0, MAX_KEPT));
}

/**
 * Keeps this tab's seat for if the tab is closed. Not once its game is over: there is nothing to go
 * back to, and the offer would say the game is still going.
 */
export function keepForLater(storage: SessionStorage, session: Session, over: boolean, now: number): void {
  if (over) forgetSeat(storage, session.room.code, session.seatId);
  else keepSeat(storage, session, now);
}

/** Forgets a seat: the player left, or the server says it is gone. */
export function forgetSeat(storage: SessionStorage, code: string, seatId: string): void {
  write(storage, read(storage).filter((kept) => !sameSeat(kept.session, code, seatId)));
}

/** The seats worth offering, newest first: not older than `KEPT_MS`. */
export function keptSeats(storage: SessionStorage, now: number): KeptSeat[] {
  return read(storage)
    .filter((kept) => now - kept.savedAt <= KEPT_MS)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** The part of the browser's `LockManager` this needs. */
export interface LockManagerLike {
  request(name: string, options: { ifAvailable: true }, callback: (lock: object | null) => Promise<void> | void): Promise<unknown>;
  query(): Promise<{ held?: Array<{ name?: string }> }>;
}

const lockName = (code: string, seatId: string): string => `boardgame.seat.${code}.${seatId}`;

/**
 * Which tab has a seat open. A tab with a seat holds a Web Lock for it for as long as it lives:
 * the browser lets go of it when the tab closes or crashes, so it can't go out of date.
 * Without Web Locks (very old browsers) nothing is known, so every kept seat is offered.
 */
export class SeatLocks {
  private held: { name: string; release: () => void } | null = null;
  constructor(private readonly locks: LockManagerLike | null) {}

  /** Holds this seat for this tab (letting go of any other); false if another tab has it. */
  hold(code: string, seatId: string): Promise<boolean> {
    const name = lockName(code, seatId);
    if (this.held?.name === name) return Promise.resolve(true);
    if (!this.locks) return Promise.resolve(true);
    this.release();
    return new Promise((resolve) => {
      void this.locks!.request(name, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return;
        }
        return new Promise<void>((release) => {
          this.held = { name, release };
          resolve(true);
        });
      });
    });
  }

  /** This tab no longer has a seat open. */
  release(): void {
    this.held?.release();
    this.held = null;
  }

  /**
   * Whether another tab has this seat open now. It only looks: trying to take the lock would, for that
   * moment, make a second look (the page is told twice when a player returns to it) find the seat taken.
   */
  async heldElsewhere(code: string, seatId: string): Promise<boolean> {
    const name = lockName(code, seatId);
    if (!this.locks || this.held?.name === name) return false;
    const { held = [] } = await this.locks.query();
    return held.some((lock) => lock.name === name);
  }
}

/** The browser's lock manager, if it has one. */
export function browserLocks(): LockManagerLike | null {
  return typeof navigator !== "undefined" && navigator.locks ? (navigator.locks as unknown as LockManagerLike) : null;
}
