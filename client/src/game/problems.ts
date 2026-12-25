/**
 * The error screens of online play (step 7.6): what went wrong, said plainly,
 * and a way on. A problem the player fixes in the form (a name taken, a bad
 * name, too many wrong codes, a busy server) stays a line under the form; a
 * problem that ends what they were doing gets a whole screen. Pure, so each
 * case is tested without a page.
 */
import type { ErrorCode, GameState, RemovalReason } from "@game/shared";
import { NOBODY, type Viewer } from "./viewer.js";

/** Why this page is showing an error screen instead of the home or invite page. */
export type Problem =
  /** Joining or watching a room was refused: there's no such room, it is full, or its game has started. */
  | { kind: "not-found" | "full" | "game-started"; code: string }
  /** This tab was in a room and isn't any more (the room closed, the seat went elsewhere…): the reason as the page says it. */
  | { kind: "left-room"; message: string };

/** The problem a refused join or watch is, or null when it belongs under the form (fixable there). */
export function joinProblem(error: ErrorCode, roomCode: string): Problem | null {
  const code = roomCode.trim().toUpperCase();
  if (error === "not-found" || error === "full" || error === "game-started") return { kind: error, code };
  return null;
}

/**
 * What to say when this tab's seat can't be taken back. Nothing when the address
 * names another room: its invite link was just opened, and the invite page must
 * show, not a screen about the old room (whose only way on is home).
 */
export function lostSeatProblem(why: string, seatRoom: string, addressRoom: string | null): string | null {
  return addressRoom !== null && addressRoom !== seatRoom ? null : why;
}

/** What a screen can offer to do next. */
export type Way = "watch" | "home";

export interface ProblemScreen {
  title: string;
  text: string;
  /** The first is the main button. */
  ways: Way[];
}

/** The title, the explanation and the ways on, for each problem. */
export function describeProblem(problem: Problem): ProblemScreen {
  switch (problem.kind) {
    case "not-found":
      return {
        title: "Room not found",
        text: `There's no room ${problem.code}. Check the code, or ask for a new link: a room closes when everyone has left it.`,
        ways: ["home"],
      };
    case "full":
      return {
        title: `Room ${problem.code} is full`,
        text: "Every seat is taken. You can watch the game, or ask the host to make room.",
        ways: ["watch", "home"],
      };
    case "game-started":
      return {
        title: "The game has already started",
        text: `Nobody can join room ${problem.code} once its game is under way, but you can watch it.`,
        ways: ["watch", "home"],
      };
    case "left-room":
      return { title: "You're out of the room", text: problem.message, ways: ["home"] };
  }
}

/** The words for "you were taken out of the game", by why (the player's own screen). */
export const REMOVED_BECAUSE: Record<RemovalReason, string> = {
  left: "You left the game.",
  disconnected: "Your connection was lost for too long, so the game went on without you.",
  idle: "You didn't play for too long on your turn, so the game went on without you.",
  kicked: "The other players voted to remove you because you weren't playing.",
};

/**
 * Why this screen's own player was taken out of a game still in play, or null:
 * never on one screen (`null`, every player) or for a watcher (`NOBODY`), and
 * not once the game is over (the results say it all).
 */
export function removalToShow(view: GameState, me: Viewer): RemovalReason | null {
  if (me === null || me === NOBODY || view.status !== "playing") return null;
  return view.players.find((p) => p.id === me)?.removed ?? null;
}

/**
 * How the page is getting on with reaching the server (9.1). A free server
 * sleeps after a quiet spell and takes about a minute to wake (SPEC.md Part 2,
 * D), and failed attempts come thick and fast meanwhile, so a failure alone
 * says nothing: only time does. Except when the device says it has no
 * internet at all: then it is "offline", whatever the time.
 */
export type ServerWait = "connected" | "connecting" | "waking" | "down" | "offline";

/** The waits the loading panel tells (never "offline": that has a note of its own, `OFFLINE`). */
export type PanelWait = Exclude<ServerWait, "offline">;

/** Until then, just "connecting": most connections take far less. */
export const WAKING_AFTER_MS = 3000;
/** Until then, "waking up": a sleeping server answers within about a minute, often a little more. */
export const DOWN_AFTER_MS = 120_000;

/**
 * Where the wait stands after `waitedMs` without a connection. `online` is
 * what the device says (`navigator.onLine`): only a "no" is believed, since
 * "yes" only means some network is attached, not that the internet is there.
 */
export function serverWait(connected: boolean, waitedMs: number, online = true): ServerWait {
  if (connected) return "connected";
  if (!online) return "offline";
  if (waitedMs < WAKING_AFTER_MS) return "connecting";
  return waitedMs < DOWN_AFTER_MS ? "waking" : "down";
}

/** On the home and invite pages while the server wakes: the page stays usable, its buttons wait. */
export const WAKING = "Waking up the game server: this can take up to a minute. You can type your name meanwhile.";

/** The note on the home and invite pages while the device is offline (the page connects by itself when it is back). */
export const OFFLINE = {
  lead: "You're offline.",
  text: "The page connects to the game server by itself when your internet is back.",
  local: "Play on one screen",
  localAfter: "works without internet.",
};

/** Shown for a moment when the internet returns, so the note going away doesn't go unnoticed. */
export const BACK_ONLINE = "You're back online.";
export const BACK_ONLINE_MS = 4000;

/** What the page remembers to say "back online": that it was offline, and that the confirmation is showing now. */
export interface BackOnline {
  wasOffline: boolean;
  shown: boolean;
}

/**
 * The next state given where the server wait stands: going offline arms it,
 * and the first moment the device is no longer offline starts the
 * confirmation (the page hides it after `BACK_ONLINE_MS`, or at once if the
 * internet goes again). The same object comes back when nothing changed.
 */
export function nextBackOnline(state: BackOnline, server: ServerWait): BackOnline {
  if (server === "offline") return state.wasOffline && !state.shown ? state : { wasOffline: true, shown: false };
  return state.wasOffline ? { wasOffline: false, shown: true } : state;
}

/** The server down screen: only after DOWN_AFTER_MS, never while a sleeping server may still be waking. */
export const SERVER_DOWN = {
  title: "Can't reach the game server",
  text: "It hasn't answered for two minutes. Check your internet connection. The page keeps trying by itself; your seat in a game is kept while you are away.",
};
