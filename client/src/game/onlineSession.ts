/**
 * What a browser keeps of its online game, to get back into it (step 6.5):
 * the seat's secret token, so a refresh or a lost connection comes back to
 * the same seat, and the room's moves, so after a server restart this
 * browser can open the room again (`room:restore`, SPEC.md Part 2, C).
 *
 * Kept in `sessionStorage`: each tab is its own player (two tabs can be two
 * players), it survives a refresh, and closing the tab forgets it. (A closed
 * tab's seat is offered again by `seatKeeper.ts`.) Pure apart from the
 * storage it is given, so it can be tested without a page.
 */
import { startOnlineGame, type ErrorCode, type GameEvent, type GameSoFar, type GameState, type PlayerId, type Rejoined, type Reply, type Room } from "@game/shared";
import { addToLog, logEntry, startingLog, type LogEntry } from "./log.js";
import { receiveMove, type Truth } from "./onlineMoves.js";

export const SESSION_KEY = "boardgame.online";

/** This tab's seat in a room, and the game so far (null before the host starts it). */
export interface Session {
  room: Room;
  seatId: PlayerId;
  token: string;
  game: GameSoFar | null;
}

/** The part of `Storage` this needs; tests pass a plain one. */
export type SessionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function saveSession(storage: SessionStorage, session: Session): void {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage full or turned off: the game goes on; only coming back after a refresh is lost.
  }
}

export function clearSession(storage: SessionStorage): void {
  storage.removeItem(SESSION_KEY);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether a value has the outline of a session (the server and `replay` check the rest). */
export function isSession(value: unknown): value is Session {
  if (!isRecord(value) || !isRecord(value.room) || typeof value.room.code !== "string") return false;
  if (typeof value.seatId !== "string" || typeof value.token !== "string") return false;
  const { game } = value;
  return game === null || (isRecord(game) && isRecord(game.start) && Array.isArray(game.moves));
}

/**
 * The saved session, or null if there is none or it can't be read. Only its
 * outline is checked here: the server checks a copy sent back to it, and
 * `replay` refuses a game that doesn't play.
 */
export function loadSession(storage: SessionStorage): Session | null {
  let value: unknown;
  try {
    value = JSON.parse(storage.getItem(SESSION_KEY) ?? "null");
  } catch {
    return null;
  }
  return isSession(value) ? value : null;
}

/**
 * Whether to send this tab's copy of the game (`room:restore`) after the
 * server refused its token. The server doesn't know the room (it restarted),
 * or knows it but not this token (another browser opened the room again
 * first): either way the copy can bring the player back, if there is a game.
 * Before the game starts there is nothing to restore.
 */
export const restoreAfter = (refused: ErrorCode, session: Session): boolean =>
  session.game !== null && (refused === "not-found" || refused === "not-in-room");

/** Refused only for now: the server is full, or takes no more copies from this network or connection at the moment. */
export const busyNow = (refused: ErrorCode): boolean => refused === "server-busy" || refused === "too-fast";

/** One connection may send a copy every ten seconds. */
export const COPY_AGAIN_MS = 10_000;
export const COPY_TRIES = 12;

/**
 * Sends this tab's copy of the game, and again a little later for as long as the
 * server is too busy to take it: giving up at once would cost the player their
 * seat. Null once `over`, at once even in the middle of a wait: the player left
 * or the connection went. `waiting` is told each time it has to wait.
 */
export async function sendCopy(
  send: () => Promise<Reply<Rejoined>>,
  over: AbortSignal,
  waiting: () => void,
): Promise<Reply<Rejoined> | null> {
  for (let tries = 1; ; tries++) {
    const reply = await send();
    if (over.aborted) return null;
    if (reply.ok || !busyNow(reply.error.code) || tries === COPY_TRIES) return reply;
    waiting();
    await pause(COPY_AGAIN_MS, over);
    if (over.aborted) return null;
  }
}

/** Waits this long, or until `over`. */
function pause(ms: number, over: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const end = () => {
      clearTimeout(timer);
      over.removeEventListener("abort", end);
      done();
    };
    const timer = setTimeout(end, ms);
    over.addEventListener("abort", end);
  });
}

/** A game worked out from its start and moves: the truth, and the log of everything that happened. */
export interface Replayed {
  truth: Truth;
  log: LogEntry[];
}

/**
 * Plays a game from its start through every move, as the moves arrived when
 * it was played: the same game every other browser has. No playback: the
 * screen shows the end at once. Throws if a move is missing or repeated.
 */
export function replay(game: GameSoFar, me: PlayerId | null): Replayed {
  let truth: Truth = { state: startOnlineGame(game.start), seq: 0 };
  let log = startingLog(truth.state);
  let id = log.length;
  for (const move of game.moves) {
    const received = receiveMove(truth, move, me);
    if (received.kind === "outOfStep") throw new Error(received.message);
    truth = received.truth;
    if (received.kind !== "applied") continue;
    for (const event of received.events) {
      const entry = logEntry(event, truth.state, id + 1);
      if (!entry) continue;
      id = entry.id;
      log = addToLog(log, entry);
    }
  }
  return { truth, log };
}

/**
 * The moves a browser missed: those in `now` after the last it had in `had` (the game as it kept it), each with
 * its events and the game it led to, for "While you were away". Nothing if it had no game (a game it joined at
 * its start has no missed moves), or if the moves don't play.
 */
export function missedMoves(had: GameSoFar | null, now: GameSoFar | null, me: PlayerId | null): Array<{ events: GameEvent[]; after: GameState }> {
  if (!had || !now) return [];
  try {
    let { truth } = replay(had, me);
    const missed: Array<{ events: GameEvent[]; after: GameState }> = [];
    for (const move of now.moves) {
      if (move.seq <= truth.seq) continue;
      const received = receiveMove(truth, move, me);
      if (received.kind === "outOfStep") break;
      truth = received.truth;
      if (received.kind === "applied") missed.push({ events: received.events, after: received.truth.state });
    }
    return missed;
  } catch {
    return [];
  }
}
