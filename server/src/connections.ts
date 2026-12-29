/**
 * Connects each player's socket to the room store: one handler per message in
 * `shared/src/protocol.ts`. The player's seat comes from their connection,
 * never from a message, and moves go to everyone in the room in order. A
 * watcher is in the hub's room (hub.ts) too, so gets the same updates and
 * moves, but holds no seat and so can send no moves. A move the engine refuses
 * is answered to its sender and goes no further (SPEC.md Part 2, C).
 *
 * A lost connection keeps its seat, marked away, for the player to come back
 * to with the seat's token (`room:rejoin`). Before the game starts, a seat
 * away for `seatGraceMs` is given up, or for `calledGraceMs` if its player asked
 * to be called back (13.9: a phone soon cuts off a page behind another app, and
 * they wait there to hear that the game starts); during the game the turn clock decides
 * (clock.ts), and a room with nobody connected for `emptyRoomMs` closes. After
 * a restart the saved rooms are open again with everyone away: a waiting seat
 * is then kept for `restartGraceMs`.
 *
 * The server follows each game (the store applies every move to its own copy),
 * which also runs the turn clock: when a player's time runs out, or an auction's,
 * the server sends its own move (`removePlayer`, `closeAuction`, `openKick`)
 * like any other, so every browser applies it at the same point. It is also how
 * a player whose page is hidden can be called back (notices.ts).
 */
import {
  DEV_VERSION,
  REPORT_REASONS,
  ROOM_VISIBILITIES,
  versionsMatch,
  type CallJoined,
  type GameAction,
  type PlayerId,
  type IceServer,
  type Reply,
  type ReportReason,
  type ErrorCode,
  type ReplyTo,
  type Rejoined,
} from "@game/shared";
import { Addresses } from "./addresses.js";
import { ANSWERED_IN, BACK_AFTER } from "./adminApi.js";
import { Calls, checkSignal } from "./calls.js";
import { TurnClock, type ClockTimes } from "./clock.js";
import { Countries } from "./countries.js";
import type { GameSocket, Hub, Refusal } from "./hub.js";
import { GuessLimit, RoomError, type RoomStore } from "./rooms.js";
import { LONG, RateLimiter, measure, type Verdict } from "./limits.js";
import { NEARLY_OUT_MS, Notices } from "./notices.js";
import { checkAddress, type Pusher } from "./push.js";
import type { Relay } from "./relay.js";
import { SentReports, type SendReport } from "./reports.js";
import { GameRecords } from "./stats/games.js";
import { groupIn, type Refused, type Stats } from "./stats/stats.js";
import { WaitingRooms } from "./stats/unstarted.js";
import { checkVoice } from "./voice.js";

type Timer = ReturnType<typeof setTimeout>;

export interface ConnectionOptions {
  /** This server's game version; pages with another are refused (DEV_VERSION refuses none). */
  version?: string;
  /** Before the game starts, a seat whose connection is lost is given up after this long. */
  seatGraceMs?: number;
  /** The same after a restart: longer, as a new version of the game asks players to reload the page first. */
  restartGraceMs?: number;
  calledGraceMs?: number;
  /** A started room with no player connected closes after this long. */
  emptyRoomMs?: number;
  /** The turn clock's times (tests shorten them). */
  clockTimes?: Partial<ClockTimes>;
  clockRetryMs?: number;
  /**
   * A public room fills itself with bots (12.7): the first after a wait in the
   * `first` window with nobody joining, then one every `gap`, until it is full
   * or started; a person joining starts the first wait again. `random` picks
   * the times (0 up to 1); tests pass their own. `false`: rooms don't fill.
   */
  botFill?: false | { first?: readonly [number, number]; gap?: readonly [number, number]; random?: () => number };
  /** Counts how the game is used, for the admin page; none: nothing is counted. */
  stats?: Stats;
  /** Remembers each player's country, for the admin page. */
  countries?: Countries;
  /** The relay for live chat; none: private rooms connect directly or not at all, and public rooms have no live chat. */
  relay?: Relay;
  /** Passes a player's report on to the people who run the game; none: players are told that reports can't be sent. */
  sendReport?: SendReport;
  /** Sends notifications to players whose page is hidden; none: pages don't offer them. */
  push?: Pusher;
  /** How much of the turn clock is left when its player is warned (tests shorten it). */
  nearlyOutMs?: number;
  /** Limit how fast, and how big, each connection's messages may be (limits.ts); on unless a test turns it off. */
  rateLimits?: boolean;
}

/** How long a public room waits for a person before a bot joins, and then between bots (ms, from to): docs/BOTS.md, section 7. */
export const FILL_FIRST_MS: readonly [number, number] = [20_000, 60_000];
export const FILL_GAP_MS: readonly [number, number] = [5_000, 25_000];

export const SEAT_GRACE_MS = 30_000;
export const RESTART_GRACE_MS = 3 * 60_000;
export const CALLED_GRACE_MS = 3 * 60_000;
export const EMPTY_ROOM_MS = 10 * 60_000;
/** The server's own move, if it ever fails, is tried again after this long. */
export const CLOCK_RETRY_MS = 5_000;

/** A ticket for `room:join`: long enough that nobody guesses another player's. */
const TICKET = /^[0-9a-f]{32}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Tells a browser its own address, so that two can connect directly; free, and needs no key. */
const FINDS_ADDRESS: IceServer = { urls: ["stun:stun.cloudflare.com:3478"] };

/** The answer to a request that failed: the room's refusal, or that something is wrong here, which `failed` hears. */
function refusalOf(error: unknown, failed: () => void): Extract<Reply, { ok: false }> {
  if (error instanceof RoomError) return { ok: false, error: { code: error.reason, message: error.message } };
  console.error(error);
  failed();
  return { ok: false, error: { code: "server-error", message: "Something went wrong on the server; please try again" } };
}

/**
 * Runs a request and answers it: what it gives back, or the room's refusal.
 * A sender that left out the reply callback gets no answer, and can't crash
 * the server.
 */
function answerWith<T extends object>(reply: unknown, run: () => T, failed: () => void): void {
  let result: Reply<T>;
  try {
    result = { ok: true, ...run() };
  } catch (error) {
    result = refusalOf(error, failed);
  }
  if (typeof reply === "function") (reply as ReplyTo<T>)(result);
}

/** The refusals that keep a player out of a room; at another they can try again (a name that is taken). */
const REFUSED: readonly string[] = ["game-started", "full", "not-found", "too-many-guesses"] satisfies Refused[];

const badMessage = (message: string) => new RoomError("bad-message", message);

export function handleConnections(hub: Hub, store: RoomStore, options: ConnectionOptions = {}): void {
  const {
    version = DEV_VERSION,
    seatGraceMs = SEAT_GRACE_MS,
    restartGraceMs = RESTART_GRACE_MS,
    calledGraceMs = CALLED_GRACE_MS,
    emptyRoomMs = EMPTY_ROOM_MS,
    nearlyOutMs = NEARLY_OUT_MS,
    countries = new Countries(),
  } = options;
  /** The connection holding each seat now. */
  const holders = new Map<PlayerId, GameSocket>();
  /** Timers that give up an away seat (by seat) or close a room nobody is connected to (by code). */
  const seatTimers = new Map<PlayerId, Timer>();
  const roomTimers = new Map<string, Timer>();
  /** Each public room's timer for its next bot. */
  const fillTimers = new Map<string, Timer>();
  /** Each started game's turn clock, the timer for its next move, and the one for warning its player. */
  const clocks = new Map<string, { clock: TurnClock; timer?: Timer; warning?: Timer }>();
  const notices = new Notices(options.push?.send);

  /** The limits a new connection doesn't reset. */
  const addresses = new Addresses();
  const reports = new SentReports();
  const calls = new Calls();
  const waitingRooms = new WaitingRooms();
  const records = options.stats && new GameRecords(options.stats, store, countries, version);
  /** Players who lost their connection while their game went on for them, not yet back: their room, and since when. */
  const lostPlayers = new Map<PlayerId, { code: string; at: number }>();
  const neverBack = (id: PlayerId) => {
    if (lostPlayers.delete(id)) options.stats?.count("back", "gone");
  };
  /** The rooms whose clock couldn't make its move. */
  const stopped = new Set<string>();
  const requestFailed = () => options.stats?.problem("failed");
  const refusal = (error: unknown) => refusalOf(error, requestFailed);
  const answer = <T extends object>(reply: unknown, run: () => T) => answerWith(reply, run, requestFailed);
  /** The most people in rooms, and rooms, there were at once on the day. */
  const busiest = () => {
    options.stats?.highest("people", holders.size);
    options.stats?.highest("rooms", store.size);
  };
  /** Whose game is over: the game ended, or they are bankrupt. Whoever left it or was removed didn't play it to the end. */
  const playedOn = (code: string) => {
    const { state } = store.followed(code)!;
    for (const player of state.players) {
      if (!player.removed && (player.bankrupt || state.status === "finished")) holders.get(player.id)?.data.visit?.finished();
    }
  };
  const callChanged = (code: string) => hub.to(code).emit("call:members", calls.members(code));
  /** Out of the live chat: they left it or the room, or their connection is lost. */
  const hangUp = (code: string, id: PlayerId) => {
    if (calls.leave(code, id)) callChanged(code);
  };

  const stopTimer = <K>(timers: Map<K, Timer>, key: K) => {
    clearTimeout(timers.get(key));
    timers.delete(key);
  };

  /** Tells the room the clock, and sets the timer for the server's next move. */
  const clockChanged = (code: string) => {
    const held = clocks.get(code);
    if (!held) return;
    hub.to(code).emit("room:clock", held.clock.view(Date.now()));
    clearTimeout(held.timer);
    const due = held.clock.next();
    if (due) held.timer = setTimeout(() => clockRanOut(code), Math.max(0, due.at - Date.now()));
    warnInTime(code);
  };

  /** The player the game waits for hears that their time is nearly out, if they aren't looking. */
  const warnInTime = (code: string) => {
    const held = clocks.get(code);
    clearTimeout(held?.warning);
    const view = held?.clock.view(Date.now());
    if (!held || !view) return;
    const wait = notices.clock(code, view.playerId, view.removeInMs, nearlyOutMs);
    if (wait !== null) held.warning = setTimeout(() => warnInTime(code), wait);
  };

  /** The game changed: the clock follows it. `mover` is the player who made the move; null for the server. */
  const followClock = (code: string, mover: PlayerId | null) => {
    const held = clocks.get(code);
    const followed = store.followed(code);
    const room = store.get(code);
    if (!held || !followed || !room) return;
    playedOn(code);
    if (followed.state.status === "finished") records?.over(code);
    // A host taken out of the game hands the role on.
    if (store.rehost(code)) roomUpdated(code);
    held.clock.follow(followed.state, Date.now(), mover, room.away);
    notices.follow(code, followed.state);
    clockChanged(code);
  };

  /** The clock of a started game, started if it hasn't been (a new game, or the room restored after a restart). */
  const clockOf = (code: string) => {
    let held = clocks.get(code);
    if (!held) {
      held = { clock: new TurnClock(options.clockTimes) };
      clocks.set(code, held);
      followClock(code, null);
    }
    return held.clock;
  };

  /** The server's own move, sent to everyone like any other. */
  const serverMove = (code: string, action: GameAction) => {
    hub.to(code).emit("game:move", store.serverMove(code, action));
    followClock(code, null);
  };

  const clockRanOut = (code: string) => {
    const due = clocks.get(code)?.clock.next();
    if (!due) return;
    if (due.at > Date.now()) return clockChanged(code);
    try {
      serverMove(code, due.action);
    } catch (error) {
      // The clock and the rules should always agree. If they don't, not again at once, and again, for ever.
      console.error(`The server's own move in room ${code} failed:`, error);
      if (!stopped.has(code)) options.stats?.problem("stopped");
      stopped.add(code);
      const held = clocks.get(code);
      if (held) held.timer = setTimeout(() => clockRanOut(code), options.clockRetryMs ?? CLOCK_RETRY_MS);
    }
  };

  /**
   * A public room that is open and has a person in it gets its next bot after
   * a random wait from `window`; then the next after the shorter one, until
   * the room is full. Starting it again (a person joined, someone left or the
   * host changed the seats) replaces the wait. Private rooms never fill.
   */
  const fill = options.botFill === false ? undefined : (options.botFill ?? {});
  const scheduleFill = (code: string, window: readonly [number, number] | undefined = fill?.first ?? FILL_FIRST_MS) => {
    stopTimer(fillTimers, code);
    const room = store.get(code);
    if (!fill || !room || room.visibility !== "public" || room.started || room.seats.length >= room.maxPlayers) return;
    const random = fill.random ?? Math.random;
    const wait = window[0] + random() * (window[1] - window[0]);
    const timer = setTimeout(() => {
      fillTimers.delete(code);
      const now = store.get(code);
      if (!now || now.started || now.seats.length >= now.maxPlayers || !store.hasPersonHere(code)) return; // a person coming back starts it again
      store.addBot(code, now.hostId);
      roomUpdated(code);
      scheduleFill(code, fill.gap ?? FILL_GAP_MS);
    }, wait);
    fillTimers.set(code, timer);
  };

  const stopClock = (code: string) => {
    clearTimeout(clocks.get(code)?.timer);
    clearTimeout(clocks.get(code)?.warning);
    clocks.delete(code);
  };

  /** Tells everyone in the room how it is now, if it is still open. */
  const roomUpdated = (code: string) => {
    const room = store.get(code);
    if (room) hub.to(code).emit("room:updated", room);
  };

  /**
   * The room is gone: everyone still in it (watchers, and players when the
   * game can't go on) is told, with why, and is no longer in it.
   */
  const roomClosed = (code: string, message: string) => {
    hub.to(code).emit("room:closed", { code, message });
    for (const member of hub.members(code)) {
      if (member.data.seat?.code === code) holders.delete(member.data.seat.id);
      member.data.seat = undefined;
      member.data.watching = undefined;
      member.leave(code);
    }
    stopTimer(roomTimers, code);
    stopTimer(fillTimers, code);
    stopClock(code);
    notices.closed(code);
    calls.close(code);
    addresses.closed(code);
    countries.closed(code);
    records?.closed(code);
    stopped.delete(code);
    for (const [id, lost] of lostPlayers) if (lost.code === code) neverBack(id);
    const unstarted = waitingRooms.closed(code);
    if (unstarted) options.stats?.count("unstarted", unstarted);
  };

  /** A player gives up their seat (or it is given up for them); the last one out closes the room. */
  const freeSeat = (code: string, id: PlayerId) => {
    stopTimer(seatTimers, id);
    holders.delete(id);
    notices.gone(id);
    neverBack(id);
    hangUp(code, id);
    // Should it be the last one, the room closes with its game.
    if (store.get(code)?.seats.every((seat) => seat.bot || seat.id === id)) records?.over(code);
    const room = store.leave(code, id);
    if (room) {
      // Whoever left a game is still shown in it.
      if (!room.started) countries.left(code, id);
      waitingRooms.left(code, id);
      roomUpdated(code);
      scheduleFill(code);
      // The last one connected left, and the others are away: as when their connection is lost.
      if (room.started && store.allAway(code)) closeIfEmpty(code);
    } else roomClosed(code, `Room ${code} closed: every player left`);
  };

  /** The seat of a player whose connection is lost is given up after `ms`, unless they are back. */
  const giveUpSeatIn = (ms: number, code: string, id: PlayerId) => {
    stopTimer(seatTimers, id);
    const timer = setTimeout(() => {
      seatTimers.delete(id);
      if (store.isAway(code, id)) freeSeat(code, id);
    }, ms);
    seatTimers.set(id, timer);
  };

  /** A room nobody is connected to closes after `emptyRoomMs`, unless someone is back. */
  const closeIfEmpty = (code: string) => {
    stopTimer(roomTimers, code);
    const timer = setTimeout(() => {
      roomTimers.delete(code);
      if (!store.allAway(code)) return;
      records?.over(code, Date.now() - emptyRoomMs);
      store.close(code);
      roomClosed(code, `Room ${code} closed: no player was connected`);
    }, emptyRoomMs);
    roomTimers.set(code, timer);
  };

  /** Whether the game goes on, and this player is still in it. */
  const inPlay = (code: string, id: PlayerId): boolean => {
    const state = store.followed(code)?.state;
    return state?.status === "playing" && state.players.some((player) => player.id === id && !player.bankrupt);
  };

  /** A player is back in a started game: the clock gives them their time to move, and they hear it. */
  const cameBack = (code: string, id: PlayerId) => {
    const game = store.followed(code);
    if (!game) return;
    const lost = lostPlayers.get(id);
    if (lost && inPlay(code, id)) {
      lostPlayers.delete(id);
      records?.note(code, "back");
      options.stats?.count("back", groupIn(BACK_AFTER, Date.now() - lost.at));
    } else neverBack(id);
    clockOf(code).back(id, Date.now());
    clockChanged(code);
  };

  if (options.stats) options.stats.savedRows = () => store.savedToday?.now ?? 0;
  store.whenUnsaved(() => options.stats?.problem("unsaved"));

  // After a restart: the saved rooms wait for their players, whose return starts the turn clocks.
  const leftLongAgo = (code: string) => records?.over(code, store.emptySinceOf(code) ?? undefined);
  for (const room of store.loadSaved(emptyRoomMs, leftLongAgo)) {
    if (room.started) {
      // It may have ended just before the server stopped.
      if (store.followed(room.code)?.state.status === "finished") leftLongAgo(room.code);
      closeIfEmpty(room.code);
      continue;
    }
    waitingRooms.reopened(room.code);
    for (const id of room.away) giveUpSeatIn(restartGraceMs, room.code, id);
  }

  hub.admit((page) => versionsMatch(page, version));
  hub.running = (socket, run) => store.countingFor(socket.source, run);
  hub.failed = requestFailed;
  hub.answered = (ms) => options.stats?.count("answers", groupIn(ANSWERED_IN, ms));

  hub.onConnection((socket, from) => {
    if (options.stats && from.crashed === "1") options.stats.problem("crashed");
    socket.data.visit = options.stats?.visit(socket.source, socket.country, from);
    const guesses = new GuessLimit();
    const limiter = new RateLimiter();
    // Every incoming message passes the size and rate checks first; a refused one does nothing.
    if (options.rateLimits !== false) {
      const refusalFor = (verdict: Verdict): Refusal | null => {
        if (verdict === "ok") return null;
        const [code, message]: [ErrorCode, string] =
          verdict === "too-fast" ? ["too-fast", "You are sending too fast; wait a moment"] : ["bad-message", "That message is too big or isn't in the right form"];
        return { answer: { ok: false, error: { code, message } }, end: verdict === "abusive" };
      };
      socket.screen({
        unread: (event, length, tooLong) => {
          if (tooLong) return refusalFor(limiter.refuse("too-big"));
          const verdict = limiter.speed(event);
          if (verdict !== "ok" || length <= LONG || addresses.mayRead(socket.source, length)) return refusalFor(verdict);
          return refusalFor(limiter.refuse("too-fast"));
        },
        read: (event, args) => {
          const { chars, binary } = measure(args);
          // Only a voice message is binary.
          return refusalFor(binary && event !== "chat:voice" ? limiter.refuse("too-big") : limiter.size(event, chars));
        },
      });
    }
    /** The seat this connection holds; refuses a request that needs one. */
    const seat = () => {
      if (!socket.data.seat) throw new RoomError("not-in-room", "You aren't in a room");
      return socket.data.seat;
    };
    const notSeated = () => {
      if (socket.data.seat || socket.data.watching) {
        throw new RoomError("already-in-room", "You are already in a room; leave it first");
      }
    };
    /** This connection takes the seat; a connection that held it before (another tab) is told it no longer does. */
    const sitDown = (code: string, id: PlayerId) => {
      const before = holders.get(id);
      if (before && before !== socket) {
        before.data.seat = undefined;
        before.leave(code);
        before.emit("seat:replaced");
        // The page that has the seat now says for itself whether it wants to be called.
        notices.callAt(id);
        hangUp(code, id);
      }
      holders.set(id, socket);
      notices.seated(code, id);
      stopTimer(seatTimers, id);
      stopTimer(roomTimers, code);
      socket.data.seat = { code, id };
      countries.sat(code, id, socket.country);
      waitingRooms.joined(code, id);
      socket.data.visit?.joined();
      if (store.followed(code)) {
        socket.data.visit?.played();
        playedOn(code);
      }
      busiest();
      socket.join(code);
      arrived(code);
    };
    /** Sits down again in a seat this player had. */
    const backInSeat = (rejoined: Rejoined): Rejoined => {
      const { code } = rejoined.room;
      addresses.back(socket.source, code);
      sitDown(code, rejoined.seatId);
      socket.to(code).emit("room:updated", rejoined.room);
      scheduleFill(code);
      cameBack(code, rejoined.seatId);
      return rejoined;
    };
    /** Lets someone into a room, or counts why not. */
    const atTheDoor = <T>(join: () => T): T => {
      try {
        return join();
      } catch (error) {
        if (error instanceof RoomError && REFUSED.includes(error.reason)) options.stats?.count("refused", error.reason as Refused);
        throw error;
      }
    };
    /** What a player or watcher who has just arrived must know besides the room. */
    const arrived = (code: string) => {
      socket.emit("chat:history", store.chatHistory(code));
      if (calls.members(code).length > 0) socket.emit("call:members", calls.members(code));
    };
    const stopWatching = () => {
      const watched = socket.data.watching;
      if (!watched) return;
      socket.data.watching = undefined;
      socket.leave(watched);
    };
    const leave = () => {
      stopWatching();
      const held = socket.data.seat;
      if (!held) return;
      // Leaving a game in play takes the player out of it at once (SPEC.md Part 2, C2).
      const player = store.followed(held.code)?.state.players.find((p) => p.id === held.id);
      if (player && !player.bankrupt && store.followed(held.code)!.state.status === "playing") {
        serverMove(held.code, { type: "removePlayer", playerId: held.id, reason: "left" });
      }
      socket.data.seat = undefined;
      socket.leave(held.code);
      freeSeat(held.code, held.id);
    };
    /** The connection was lost: the seat waits for its player (`room:rejoin`). */
    const lost = () => {
      // With nobody connected the server may stop within a minute or two.
      if (hub.size === 0) options.stats?.hurry();
      stopWatching();
      const held = socket.data.seat;
      if (!held) return;
      socket.data.seat = undefined;
      holders.delete(held.id);
      notices.looking(held.id, false);
      hangUp(held.code, held.id);
      const room = store.disconnect(held.code, held.id);
      if (!room) return;
      roomUpdated(held.code);
      if (room.started) {
        if (inPlay(held.code, held.id)) lostPlayers.set(held.id, { code: held.code, at: Date.now() });
        clockOf(held.code).lost(held.id, Date.now());
        clockChanged(held.code);
      }
      // Longer for who waits to be called. The host isn't: the others wait for them, and nobody else can start the game.
      if (!room.started) giveUpSeatIn(notices.canCall(held.id) && room.hostId !== held.id ? calledGraceMs : seatGraceMs, held.code, held.id);
      else if (store.allAway(held.code)) closeIfEmpty(held.code);
    };

    // Only from players who agreed to it, and joined to nothing else we know of them (stats/players.ts).
    socket.on("player:counted", (number: unknown) => {
      if (socket.data.seat && store.followed(socket.data.seat.code)) options.stats?.player(socket.source, number, socket.data.visit);
    });

    socket.on("player:forget", (number: unknown, reply: unknown) => {
      const forgotten = options.stats?.forgetPlayer(number) ?? Promise.resolve();
      void forgotten.then(() => {
        if (typeof reply === "function") (reply as (answer: { ok: true }) => void)({ ok: true });
      });
    });

    socket.on("ping", () => {
      socket.emit("pong", Date.now());
    });

    socket.on("room:create", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (
          !isRecord(request) ||
          typeof request.name !== "string" ||
          typeof request.maxPlayers !== "number" ||
          !ROOM_VISIBILITIES.includes(request.visibility as never)
        ) {
          throw badMessage("Creating a room needs a name, a number of players, and public or private");
        }
        addresses.mayOpen(socket.source);
        const { room, seat: created, token } = store.create(request.name, request.maxPlayers, request.visibility as never);
        addresses.opened(socket.source, room.code);
        options.stats?.count("rooms", room.visibility);
        waitingRooms.opened(room.code, created.id);
        sitDown(room.code, created.id);
        scheduleFill(room.code);
        return { room, seatId: created.id, token };
      });
    });

    socket.on("room:join", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string" || typeof request.name !== "string") {
          throw badMessage("Joining a room needs its code and a name");
        }
        const { code, name } = request;
        const ticket = typeof request.ticket === "string" && TICKET.test(request.ticket) ? request.ticket : undefined;
        // The answer to this browser's first request was lost: it has a seat already.
        const seated = ticket && store.seatWithTicket(code, ticket);
        if (seated) return backInSeat(store.rejoin(code, seated));
        const { room, seat: joined, token } = atTheDoor(() => guesses.check(() => addresses.guess(socket.source, () => store.join(code, name, ticket))));
        sitDown(room.code, joined.id);
        // The others hear about the new player; the player gets the room in the reply.
        socket.to(room.code).emit("room:updated", room);
        scheduleFill(room.code);
        return { room, seatId: joined.id, token, game: null };
      });
    });

    socket.on("room:rejoin", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string" || typeof request.token !== "string") {
          throw badMessage("Coming back to a seat needs the room's code and the seat's token");
        }
        const { code, seatId, token } = request;
        const moves = typeof request.moves === "number" ? request.moves : 0;
        // A proven seat isn't a guess, even if this server lost the room: after a restart a whole school comes back at once.
        const proven = store.provesSeat(code, seatId, token);
        const rejoin = () => store.rejoin(code, token, moves, proven ? (seatId as PlayerId) : undefined);
        const rejoined = proven ? rejoin() : guesses.check(() => addresses.guess(socket.source, rejoin));
        return backInSeat(rejoined);
      });
    });

    socket.on("room:restore", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        let restored;
        try {
          restored = store.restore(request, () => addresses.mayOpen(socket.source));
        } catch (error) {
          if (error instanceof RoomError && error.reason === "moves-differ") {
            const code = (request as { room: { code: string } }).room.code.trim().toUpperCase();
            store.close(code);
            roomClosed(code, error.message);
          }
          throw error;
        }
        const { rejoined, added, opened } = restored;
        const { code } = rejoined.room;
        if (opened) {
          // It may take the place of the lobby it began in, as saved. Whoever is there with a seat in the game only needs
          // to come back to it, as after a lost connection; a stranger isn't in it. And the seats' timers end.
          const seats = new Set(rejoined.room.seats.map((seat) => seat.id));
          for (const member of hub.members(code)) {
            const seated = member.data.seat;
            if (!seated || !seats.has(seated.id)) continue;
            member.data.seat = undefined;
            holders.delete(seated.id);
            member.disconnect();
          }
          waitingRooms.started(code);
          roomClosed(code, `Room ${code} closed: its game had already begun`);
          for (const id of seats) stopTimer(seatTimers, id);
          addresses.opened(socket.source, code);
        } else addresses.back(socket.source, code);
        // The others back before this browser missed these moves: they get them in order.
        for (const move of added) hub.to(code).emit("game:move", move);
        sitDown(code, rejoined.seatId);
        socket.to(code).emit("room:updated", rejoined.room);
        if (added.length > 0) followClock(code, null);
        cameBack(code, rejoined.seatId);
        return rejoined;
      });
    });

    socket.on("chat:send", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("A message needs its text");
        // The sender is the connection's seat (a name or id in the message is ignored), or, with `as`,
        // a bot of this room when this connection is the room's bot runner.
        const speaker = store.speaker(code, id, request.as);
        hub.to(code).emit("chat:message", store.chat(code, speaker, request.text));
        if (speaker === id) records?.note(code, "written");
        return {};
      });
    });

    socket.on("chat:voice", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("A voice message needs its recording");
        const voice = checkVoice(request.audio, request.mime, request.ms);
        if (typeof voice === "string") throw badMessage(voice);
        hub.to(code).emit("chat:message", store.chatVoice(code, id, voice));
        records?.note(code, "voice");
        return {};
      });
    });

    socket.on("chat:report", async (request: unknown, reply) => {
      const answered = (result: Reply) => {
        if (typeof reply === "function") reply(result);
      };
      try {
        const held = socket.data.seat;
        const code = held?.code ?? socket.data.watching;
        if (!code) throw new RoomError("not-in-room", "You aren't in a room");
        if (!isRecord(request) || typeof request.reason !== "string" || !Object.hasOwn(REPORT_REASONS, request.reason)) throw badMessage("A report needs a player and a reason");
        if (request.playerId === held?.id) throw new RoomError("not-allowed", "You can't report yourself");
        const { name, messages, about } = store.reported(code, request.playerId, request.messageId);
        const room = store.get(code)!;
        const reason = request.reason as ReportReason;
        const by = room.seats.find((seat) => seat.id === held?.id)?.name ?? null;
        const report = { reason, name, by, room: { code, visibility: room.visibility, started: room.started }, messages, about };
        // The same report again: from the same person, with the same reason, and nothing written since. A watcher is known by their
        // address. The time too, as messages are numbered anew in a room opened again from a copy.
        const last = messages.at(-1);
        const key = JSON.stringify([code, held?.id ?? socket.source, request.playerId, reason, about?.id, last?.id, last?.at]);
        const send = async () => {
          const arrived = (await options.sendReport?.(report)) ?? false;
          if (arrived) options.stats?.count("reports", reason);
          return arrived;
        };
        const sent = await reports.once(key, () => addresses.report(socket.source, by === null, send));
        if (!sent) throw new RoomError("server-busy", "Your report couldn't be sent. Please try again in a few minutes");
        answered({ ok: true });
      } catch (error) {
        answered(refusal(error));
      }
    });

    socket.on("call:join", async (request: unknown, reply) => {
      const answered = (result: Reply<CallJoined>) => {
        if (typeof reply === "function") reply(result);
      };
      try {
        seat();
        const relay = (await options.relay?.()) ?? null;
        // Again: they may have left meanwhile.
        const { code, id } = seat();
        const room = store.get(code)!;
        const relayOnly = room.visibility === "public";
        if (relayOnly && !relay) throw new RoomError("not-allowed", "Live chat isn't available in public rooms right now");
        const { name } = room.seats.find((one) => one.id === id)!;
        const session = calls.join(code, id, name, isRecord(request) && request.muted === true);
        // One alone talks to nobody.
        if (calls.members(code).length > 1) records?.note(code, "live");
        callChanged(code);
        answered({ ok: true, session, iceServers: relay ?? [FINDS_ADDRESS], relayOnly });
      } catch (error) {
        answered(refusal(error));
      }
    });

    socket.on("call:leave", () => {
      const held = socket.data.seat;
      if (held) hangUp(held.code, held.id);
    });

    socket.on("call:mute", (request: unknown) => {
      const held = socket.data.seat;
      if (held && isRecord(request) && typeof request.muted === "boolean" && calls.mute(held.code, held.id, request.muted)) callChanged(held.code);
    });

    // Only between two who are in the same room's live chat now; anything else is dropped.
    socket.on("call:signal", (request: unknown) => {
      const held = socket.data.seat;
      if (!held || !isRecord(request)) return;
      const members = calls.members(held.code);
      const from = members.find((member) => member.id === held.id);
      const to = members.find((member) => member.session === request.to);
      const signal = checkSignal(request.signal);
      if (from && to && from !== to && signal) holders.get(to.id)?.emit("call:signal", { from: from.session, signal });
    });

    socket.on("clock:extend", (reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        const held = clocks.get(code);
        if (!held?.clock.extend(id)) throw new RoomError("not-allowed", "The extra minute can't be given now");
        clockChanged(code);
        return {};
      });
    });

    socket.on("room:watch", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string") throw badMessage("Watching a room needs its code");
        const { code } = request;
        const watching = guesses.check(() => addresses.guess(socket.source, () => store.watch(code)));
        const room = watching.room.code;
        socket.data.watching = room;
        socket.join(room);
        arrived(room);
        return watching;
      });
    });

    socket.on("rooms:list", (reply) => {
      answer(reply, () => ({ rooms: store.list() }));
    });

    socket.on("room:leave", (reply) => {
      answer(reply, () => {
        if (!socket.data.watching) seat();
        leave();
        return {};
      });
    });

    socket.on("seat:color", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("Choosing a colour needs the colour");
        store.setColor(code, id, request.color);
        roomUpdated(code);
        return {};
      });
    });

    socket.on("room:settings", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("Changing the settings needs the settings");
        store.changeSettings(code, id, request.settings);
        roomUpdated(code);
        // A full room made bigger has seats to fill again; any other change leaves the wait as it is.
        if (!fillTimers.has(code)) scheduleFill(code);
        return {};
      });
    });

    socket.on("room:addBot", (reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        store.addBot(code, id);
        roomUpdated(code);
        scheduleFill(code);
        return {};
      });
    });

    socket.on("room:removeBot", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("Removing a bot needs its seat");
        store.removeBot(code, id, request.seatId);
        roomUpdated(code);
        scheduleFill(code);
        return {};
      });
    });

    socket.on("game:start", (reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        const start = store.start(code, id);
        stopTimer(fillTimers, code);
        waitingRooms.started(code);
        records?.began(code);
        for (const { id: player } of start.seats) holders.get(player)?.data.visit?.began();
        roomUpdated(code);
        hub.to(code).emit("game:started", start);
        notices.started(code, store.followed(code)!.state, id);
        clockOf(code);
        return {};
      });
    });

    socket.on("game:move", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("A move needs an action");
        // The sender is the connection's seat (a playerId in the message is ignored), or, with `as`,
        // a bot of this room when this connection is the room's bot runner.
        const sender = store.speaker(code, id, request.as);
        const move = store.move(code, sender, request.action);
        hub.to(code).emit("game:move", move);
        followClock(code, sender);
        return { seq: move.seq };
      });
    });

    // Passed on to the others in the room as it is: who has which offer open. No reply.
    socket.on("offer:looking", (request: unknown) => {
      const held = socket.data.seat;
      if (!held || !store.game(held.code) || !isRecord(request)) return;
      const { offerId } = request;
      if (offerId !== null && !(typeof offerId === "number" && Number.isSafeInteger(offerId))) return;
      let playerId = held.id;
      try {
        playerId = store.speaker(held.code, held.id, request.as);
      } catch {
        return; // not the runner, or not a bot: nothing is passed on
      }
      socket.to(held.code).emit("offer:looking", { playerId, offerId });
    });

    socket.on("push:key", (reply) => {
      answer(reply, () => ({ key: options.push?.key ?? null }));
    });

    socket.on("push:on", (request: unknown, reply) => {
      answer(reply, () => {
        const { id } = seat();
        if (!options.push) throw new RoomError("not-allowed", "Notifications can't be sent right now");
        const address = checkAddress(request);
        if (!address) throw badMessage("This browser's address for notifications isn't one we can send to");
        notices.callAt(id, address);
        return {};
      });
    });

    socket.on("push:off", (reply) => {
      answer(reply, () => {
        notices.callAt(seat().id);
        return {};
      });
    });

    socket.on("page:looking", (request: unknown) => {
      const held = socket.data.seat;
      if (held && isRecord(request) && typeof request.looking === "boolean") notices.looking(held.id, request.looking);
    });

    socket.onLost(lost);
  });
}
