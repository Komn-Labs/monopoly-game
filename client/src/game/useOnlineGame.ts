/**
 * Runs an online game in this browser (SPEC.md Part 2, C). The server keeps
 * the room and passes on every move, numbered and with a random value; this
 * browser runs the game itself: it starts it from `game:started` and applies
 * each `game:move` with `applyMove`, in order, so every browser has the same
 * game. The events are played with `usePlayback`, as in a local game, and the
 * game screen gets the same `GamePlaying`, with `me` set to this browser's seat.
 *
 * The seat's token and the game's moves are kept in this tab (`onlineSession`):
 * after a refresh or a lost connection the browser comes back to its seat and
 * replays the game, and after a server restart it opens the room again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BotChatter,
  CHAT_HISTORY,
  OLD_VERSION,
  actionRejection,
  availableActions,
  getCurrentPlayer,
  isTurnActionType,
  kickVoters,
  newBotMemory,
  openKickVote,
  rememberEvents,
  startOnlineGame,
  type BotMemory,
  type ChatBot,
  type ChatMessage,
  type GameSoFar,
  type Utterance,
  type ClockView,
  type ErrorCode,
  type GameAction,
  type GameSettings,
  type GameStart,
  type Joined,
  type Move,
  type OfferLook,
  type PlayerId,
  type Rejoined,
  type Reply,
  type Room,
  type RoomVisibility,
  type TurnActionType,
  type Watching,
} from "@game/shared";
import { HOME, goTo, parseRoute, roomPath } from "../route.js";
import { countedTeller, retryNow, socket } from "../socket.js";
import { IN_APP } from "../nativeApp/inApp.js";
import { notifications } from "../app/useApp.js";
import { seatStorage } from "../nativeApp/seatStorage.js";
import { busyNow, clearSession, loadSession, missedMoves, replay, restoreAfter, saveSession, sendCopy, type Session, type SessionStorage } from "./onlineSession.js";
import { awaySummary, missedLines, type MissedMove } from "./awaySummary.js";
import { SeatLocks, browserLocks, forgetSeat, keepForLater, keptAt, keptSeats } from "./seatKeeper.js";
import { playSound } from "./sound.js";
import { callOf } from "./sounds.js";
import type { ChatSafety, ChatView, Connections, GamePlaying } from "./gamePlaying.js";
import { loadBlocked, saveBlocked, strangers, withBlocked, withoutBlocked } from "./blocked.js";
import { liveCall } from "./liveCall.js";
import { receiveMove, type Truth } from "./onlineMoves.js";
import { startingLog } from "./log.js";
import { NOBODY } from "./viewer.js";
import { usePlayback } from "./usePlayback.js";
import { useOnline } from "./useOnline.js";
import { useOnlineBots } from "./useOnlineBots.js";
import { DOWN_AFTER_MS, WAKING_AFTER_MS, joinProblem, lostSeatProblem, serverWait, type Problem, type ServerWait } from "./problems.js";

/** A seat to go back to: which room, as whom, and whether its game has started. */
export interface ResumableSeat {
  code: string;
  name: string;
  started: boolean;
}

/** Not in a room yet: create one or join one by its code. */
export interface OnlineLobby {
  status: "lobby";
  connected: boolean;
  /** Getting back into a game this tab was in (after a refresh): the lobby waits. */
  comingBack: boolean;
  /** Stop waiting for that (`error` says why it takes so long): the home page then offers the seat again. */
  giveUpComingBack: () => void;
  /** A seat of this browser whose tab was closed, still worth going back to (seatKeeper.ts); null: none. */
  resumable: ResumableSeat | null;
  /** Take the seat in `resumable` again in this tab. */
  resume: () => Promise<void>;
  /** Forget the seat in `resumable`: the player doesn't want it back. */
  forgetResumable: () => void;
  /** A line under the form: something the player can fix there (a name taken, …). */
  error: string | null;
  /** Something that ended what the player was doing: an error screen shows it (7.6). */
  problem: Problem | null;
  /** How reaching the server is going: "waking" shows a note on the page, "down" an error screen (9.1). */
  server: ServerWait;
  /** Close the error screen (the page goes home). */
  dismissProblem: () => void;
  /** Try to connect again now, without waiting for the next automatic try. */
  retry: () => void;
  /** Whether the player accepts the terms, asked the first time (App.tsx adds it); `create`, `join` and `resume` ask by themselves. */
  mayPlay?: () => Promise<boolean>;
  create: (name: string, maxPlayers: number, visibility: RoomVisibility) => Promise<void>;
  join: (code: string, name: string) => Promise<void>;
  /** Look at a room's game without a seat (7.2): any room whose code is known, started or not. */
  watch: (code: string) => Promise<void>;
}

/** In a room, waiting for the host to start the game. */
export interface OnlineWaiting {
  status: "waiting";
  room: Room;
  /** This browser's seat; null when only watching. */
  me: PlayerId | null;
  error: string | null;
  /** Choose this seat's colour (a PLAYER_COLORS value); the server tells everyone. */
  chooseColor: (color: string) => Promise<void>;
  /** Host only, before the start: change the room's house rules or size; the server tells everyone. */
  changeSettings: (change: Partial<GameSettings>) => Promise<void>;
  /** Host only, before the start: add a computer player in the next seat; the server picks its name. */
  addBot: () => Promise<void>;
  /** Host only, before the start: take a bot out of its seat. */
  removeBot: (seatId: PlayerId) => Promise<void>;
  /** Host only: start the game with the room's settings. */
  start: () => Promise<void>;
  leave: () => void;
  chat: ChatView;
}

/** The server runs another version of the game: this page must reload. */
export interface OnlineOutdated {
  status: "outdated";
}

export type OnlineGame = OnlineLobby | OnlineWaiting | OnlineOutdated | GamePlaying;

/** This tab's storage; none (private mode with storage off) only loses coming back after a refresh. */
const storage = (): SessionStorage | null => {
  try {
    // The app has one window, and Android may close it: there the seat outlives it (nativeApp/seatStorage.ts).
    return IN_APP ? seatStorage(window.localStorage) : window.sessionStorage;
  } catch {
    return null;
  }
};

/** Whether the page opens by going back to a seat. The app opens without internet too, for a game on one screen: then it doesn't wait for a seat it can't reach. */
const hasSeatToComeBackTo = (): boolean => {
  const kept = storage();
  return kept !== null && loadSession(kept) !== null && !(IN_APP && !navigator.onLine);
};

/** This browser's storage that outlives the tab; none only loses coming back after closing the tab. */
const kept = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Away for less than this, nothing is said: the screen went to the game as it is, and that is enough. */
const AWAY_MIN_MS = 4000;

/** The messages this tab keeps: what the server keeps for newcomers. */
const CHAT_KEPT = CHAT_HISTORY;

const LOST = "The connection to the server was lost; getting back to your seat…";
const BUSY = "The server is busy; getting back to your seat, which can take a minute…";
/** A secret nobody can guess: 32 letters and digits. (Not `randomUUID`: a page without https, as on a phone in development, has none.) */
const newTicket = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

const NOT_SENT = "There is no connection to the server, so your report wasn't sent. Please try again in a moment";


export function useOnlineGame(): OnlineGame {
  const [connected, setConnected] = useState(socket.connected);
  const [outdated, setOutdated] = useState(false);
  const [comingBack, setComingBack] = useState(hasSeatToComeBackTo);
  const [room, setRoom] = useState<Room | null>(null);
  const [me, setMe] = useState<PlayerId | null>(null);
  /** Looking at a room's game without a seat: nothing is kept to come back to. */
  const [watching, setWatching] = useState(false);
  const [truth, setTruth] = useState<Truth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** How long the page has been without a connection, as far as the wait's stages need to know. */
  const [waitedMs, setWaitedMs] = useState(0);
  /** Goes up with "Try again", which starts the wait afresh. */
  const [tries, setTries] = useState(0);
  /** The moves arrived out of order: only a reload (which replays the game from the server) puts it right. */
  const [outOfStep, setOutOfStep] = useState(false);
  const [gameNumber, setGameNumber] = useState(0);
  /** How often the server gave this tab a seat: again after each lost connection. */
  const [seatings, setSeatings] = useState(0);
  const [looking, setLooking] = useState<Record<PlayerId, number>>({});
  const [clock, setClock] = useState<Connections["clock"]>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [blocked, setBlockedPlayers] = useState(() => loadBlocked(kept()));
  useEffect(() => liveCall.setBlocked(blocked), [blocked]);
  const playback = usePlayback(null, () => [], me ?? NOBODY);
  const { view, busy, enqueue, catchUp, reset } = playback;

  // Refs give the socket handlers the current values.
  const truthRef = useRef<Truth | null>(null);
  const meRef = useRef<PlayerId | null>(null);
  meRef.current = me;
  const roomRef = useRef<Room | null>(null);
  roomRef.current = room;
  /** What each of the room's bots remembers of its own offers (used when this browser runs the bots). */
  const botMemories = useRef(new Map<PlayerId, BotMemory>());
  /** What the bots say in the chat (only the bot runner's browser uses it), and the lines still "typing". */
  const chatter = useRef(new BotChatter(Math.random));
  const typing = useRef(new Set<ReturnType<typeof setTimeout>>());
  /** The room's bots, if this browser is the one that plays them. */
  const botsHere = (): ChatBot[] => {
    const current = roomRef.current;
    if (!current || current.botRunner === undefined || current.botRunner !== meRef.current) return [];
    return current.seats.filter((seat) => seat.bot).map(({ id, name }) => ({ id, name }));
  };
  /** A bot's line, sent as the bot after its typing time, if this browser still runs the bots then. */
  const botSay = useCallback((line: Utterance | null) => {
    if (!line) return;
    const timer = setTimeout(() => {
      typing.current.delete(timer);
      if (socket.connected && roomRef.current?.botRunner === meRef.current) socket.emit("chat:send", { text: line.text, as: line.botId }, () => {});
    }, line.typingMs);
    typing.current.add(timer);
  }, []);
  const watchingRef = useRef(false);
  watchingRef.current = watching;
  // Leaving the online pages (for the one-screen game, say) closes the connection (`useServerConnection`), so a live chat ends with it.
  useEffect(() => () => liveCall.left(), []);
  /** What this tab keeps to come back: updated with every room change and move. */
  const sessionRef = useRef<Session | null>(null);
  /** "While you were away" (13.4): the moves taken in while the page was hidden or off the server, and since when. */
  const awayMoves = useRef<MissedMove[]>([]);
  const awaySince = useRef<number | null>(null);
  /** The game this tab had kept when it went to get its seat back: what the rejoin's game is compared with. */
  const awayBefore = useRef<GameSoFar | null>(null);
  /**
   * The page is shown again, but the server hasn't answered yet: what comes now happened while the player was away. (With a
   * dead connection the page finds that out a few seconds later, and gets the rest when it is back in its seat.)
   */
  const catchingUp = useRef(false);
  /** What the player missed, told until they close it; null: nothing. How things are now is read from the game as it goes on. */
  const [missed, setMissed] = useState<string[] | null>(null);
  /**
   * The player is looking again and the page has all that happened (the server answered, or the seat is back):
   * if they were away long enough to have missed something, say what. Not for a moment's glance away (the screen
   * already went to the game as it is), and not once the game is over: the results say it.
   */
  const showAway = useCallback(() => {
    if (document.hidden) return;
    catchingUp.current = false;
    const since = awaySince.current;
    const moves = awayMoves.current;
    awaySince.current = null;
    awayMoves.current = [];
    const truth = truthRef.current;
    const me = meRef.current;
    if (since === null || !truth || me === null || Date.now() - since < AWAY_MIN_MS || truth.state.status === "finished") return;
    const lines = missedLines(moves, me);
    const { offers, turn } = awaySummary(lines, truth.state, me);
    // Something happened, or the game waits for the player.
    if (lines.length > 0 || offers.length > 0 || turn.mine) setMissed(lines);
  }, []);

  // The server calls only a player who isn't looking (13.9). What called them is done with once they are back.
  useEffect(() => {
    const seen = () => {
      if (meRef.current !== null && socket.connected) socket.emit("page:looking", { looking: !document.hidden });
      if (!document.hidden) void notifications.clear();
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);

  // In a game: whoever agreed to it is counted (counted.ts). Also after a reload, as the day may be another.
  // Only once the server has given the seat: before that it wouldn't know who is in a game.
  const inGame = me !== null && truth !== null;
  useEffect(() => {
    if (inGame) countedTeller.inGame();
  }, [inGame, gameNumber, seatings]);

  // The page is shown again: say what happened, once the server has answered. (The connection is woken by socket.ts.)
  useEffect(() => {
    const shown = () => {
      // Going away: the time counts from now, unless moves are already waiting (those came in while away before).
      if (document.visibilityState === "hidden") {
        if (awayMoves.current.length === 0) awaySince.current = Date.now();
      } else if (awaySince.current !== null) catchingUp.current = true;
    };
    document.addEventListener("visibilitychange", shown);
    // The server answered the question asked when the page came back: what it had for us has been taken in.
    socket.on("awake", showAway);
    return () => {
      document.removeEventListener("visibilitychange", shown);
      socket.off("awake", showAway);
    };
  }, [showAway]);
  /** Coming back is in progress: moves that arrive meanwhile wait here, to be applied after the replay. */
  const pendingRef = useRef<Move[] | null>(null);
  /** The try at coming back that is going on (`comeBack`): one at a time, over as soon as the player leaves or the connection goes. */
  const backing = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const stopComingBack = useCallback(() => {
    backing.current?.abort();
    backing.current = null;
    pendingRef.current = null;
  }, []);

  /** Which tab has which seat open, so a seat open in a tab isn't offered in another (seatKeeper.ts). */
  const seatLocks = useRef(new SeatLocks(browserLocks()));
  const [resumable, setResumable] = useState<ResumableSeat | null>(null);
  /** The seat offered, with the session to take it with. */
  const offered = useRef<Session | null>(null);

  const keep = useCallback((change: (session: Session) => Session) => {
    if (!sessionRef.current) return;
    sessionRef.current = change(sessionRef.current);
    const store = storage();
    if (store) saveSession(store, sessionRef.current);
    // Also for later, if this tab is closed; and hold the seat so no other tab offers it.
    const later = kept();
    if (later) keepForLater(later, sessionRef.current, truthRef.current?.state.status === "finished", Date.now());
    void seatLocks.current.hold(sessionRef.current.room.code, sessionRef.current.seatId);
  }, []);

  /** Back to the lobby: no room, no game, and nothing kept to come back to. */
  const leaveRoom = useCallback(
    (why: string | null, { forget = true }: { forget?: boolean } = {}) => {
      // The seat this tab had: left, refused or closed, it is not offered again. (`forget: false`:
      // another tab took it over and now keeps it, or the server couldn't take the player back just now.)
      const store = storage();
      const had = sessionRef.current ?? (store && loadSession(store));
      const later = kept();
      if (had && forget && later) forgetSeat(later, had.room.code, had.seatId);
      seatLocks.current.release();
      void notifications.left();
      truthRef.current = null;
      sessionRef.current = null;
      stopComingBack();
      // What was missed in a room is not told in the next one.
      awayMoves.current = [];
      awaySince.current = null;
      awayBefore.current = null;
      catchingUp.current = false;
      setMissed(null);
      botMemories.current = new Map();
      typing.current.forEach(clearTimeout);
      typing.current.clear();
      chatter.current = new BotChatter(Math.random);
      if (store) clearSession(store);
      setTruth(null);
      setRoom(null);
      setMe(null);
      setWatching(false);
      watchingRef.current = false;
      setComingBack(false);
      setClock(null);
      setChatMessages([]);
      draft.current = "";
      liveCall.left();
      reset(null, []);
      setOutOfStep(false);
      setError(null);
      setProblem(why === null ? null : { kind: "left-room", message: why });
    },
    [reset, stopComingBack],
  );

  /** Applies one move from the server to the game, in order, and keeps it. */
  const takeMove = useCallback(
    (move: Move) => {
      const current = truthRef.current;
      if (!current) return;
      if (move.seq <= current.seq) return; // Already in the replayed game.
      const received = receiveMove(current, move, meRef.current);
      if (received.kind === "outOfStep") {
        console.error(received.message);
        setOutOfStep(true);
        return;
      }
      truthRef.current = received.truth;
      setTruth(received.truth);
      keep((session) => (session.game ? { ...session, game: { ...session.game, moves: [...session.game.moves, move] } } : session));
      if (received.kind === "applied") {
        for (const seat of roomRef.current?.seats ?? []) {
          if (!seat.bot) continue;
          if (!botMemories.current.has(seat.id)) botMemories.current.set(seat.id, newBotMemory());
          rememberEvents(botMemories.current.get(seat.id)!, seat.id, received.events, current.state.turn.number);
        }
        if (document.hidden || catchingUp.current) {
          // Nobody is looking, or was as it happened: no animation to wait for, and no sound but the one that calls them back. The screen goes to the game as it is now.
          // (A watcher is told nothing: there is no one to tell.)
          if (meRef.current !== null) {
            awaySince.current ??= Date.now();
            awayMoves.current.push({ events: received.events, after: received.truth.state });
          }
          catchUp([{ events: received.events, after: received.truth.state }]);
          const call = callOf(received.events, meRef.current);
          if (call && document.hidden) playSound(call);
        } else enqueue(current.state, received.events, received.truth.state);
        const bots = botsHere();
        if (bots.length > 0) botSay(chatter.current.reactTo(received.events, received.truth.state, bots, Date.now()));
      }
      else if (received.mine) setError(received.reason);
    },
    [botSay, catchUp, enqueue, keep],
  );

  /** Takes a seat the server gave (new, or come back to) and the game so far, replayed at once. */
  const seatAt = useCallback(
    (seated: Joined & { game?: Rejoined["game"] }) => {
      const game = seated.game ?? null;
      // Read by what happens before the page is drawn again: the moves that came meanwhile, and what was missed.
      meRef.current = seated.seatId;
      // A page loaded again (or a seat taken again) was away since its seat was last kept, not since now.
      const later = kept();
      const lastHere = truthRef.current === null && later ? keptAt(later, seated.room.code, seated.seatId) : null;
      // What this browser missed since it last had the game: kept for "While you were away".
      const missed = missedMoves(awayBefore.current, game, seated.seatId);
      awayBefore.current = null;
      if (missed.length > 0) {
        awaySince.current ??= lastHere ?? Date.now();
        awayMoves.current.push(...missed);
      }
      sessionRef.current = { room: seated.room, seatId: seated.seatId, token: seated.token, game };
      keep((session) => session);
      setRoom(seated.room);
      setMe(seated.seatId);
      setSeatings((n) => n + 1);
      liveCall.seated(seated.seatId);
      void notifications.seated(seated.room.code, !document.hidden);
      // Back in the seat behind another app: the server takes a page that has just sat down as looked at.
      if (document.hidden) socket.emit("page:looking", { looking: false });
      setComingBack(false);
      setError(null);
      setProblem(null);
      setOutOfStep(false);
      if (!game) return;
      const replayed = replay(game, seated.seatId);
      const hadGame = truthRef.current !== null;
      truthRef.current = replayed.truth;
      setTruth(replayed.truth);
      if (!hadGame) setGameNumber((n) => n + 1);
      reset(replayed.truth.state, replayed.log);
    },
    [keep, reset],
  );

  /**
   * Back to the seat this tab had, after a refresh or a lost connection: with
   * the token, or, if the server restarted and lost the room or its last moves,
   * by opening it again from the moves kept here.
   */
  const comeBack = useCallback(async () => {
    const store = storage();
    const saved = sessionRef.current ?? (store && loadSession(store));
    if (!saved || backing.current) return;
    const attempt = new AbortController();
    backing.current = attempt;
    pendingRef.current = [];
    void seatLocks.current.hold(saved.room.code, saved.seatId);
    const lost = (why: string, keepSeat = false) => {
      const address = parseRoute(window.location.pathname, window.location.search);
      leaveRoom(lostSeatProblem(why, saved.room.code, address.page === "room" ? address.code : null), { forget: !keepSeat });
    };
    try {
      let reply: Reply<Rejoined> = await socket.emitWithAck("room:rejoin", {
        code: saved.room.code,
        seatId: saved.seatId,
        token: saved.token,
        moves: saved.game?.moves.length ?? 0,
      });
      if (attempt.signal.aborted) return;
      if (!reply.ok && saved.game && restoreAfter(reply.error.code, saved)) {
        const copy = { ...saved, game: saved.game };
        const answer = await sendCopy(() => socket.emitWithAck("room:restore", copy), attempt.signal, () => setError(BUSY));
        if (!answer) return;
        reply = answer;
      }
      if (!reply.ok) {
        const { code, message } = reply.error;
        lost(
          code === "not-found"
            ? "Your room is gone: it closed while you were away"
            : code === "not-in-room"
              ? "Your seat was given up while you were away"
              : message,
          // Not lost for good: the home page offers the seat again.
          busyNow(code),
        );
        return;
      }
      awayBefore.current = saved.game;
      seatAt(reply);
      for (const move of pendingRef.current ?? []) takeMove(move);
      showAway();
    } catch (problem) {
      // The connection went before the answer came: the seat is still ours, and the next connection asks again.
      if (attempt.signal.aborted || !socket.connected) return;
      console.error(problem);
      lost("Couldn't get back into your game");
    } finally {
      // Another try may have begun since this one was stopped.
      if (backing.current === attempt) stopComingBack();
    }
  }, [leaveRoom, seatAt, showAway, stopComingBack, takeMove]);

  /** Shows a room's game to who only looks (or shows it again): what it says is where the game is now. */
  const watchAt = useCallback(
    ({ room: watched, game }: Watching) => {
      setRoom(watched);
      if (!game) return;
      const hadGame = truthRef.current !== null;
      const replayed = replay(game, null);
      truthRef.current = replayed.truth;
      setTruth(replayed.truth);
      setOutOfStep(false);
      if (!hadGame) setGameNumber((n) => n + 1);
      reset(replayed.truth.state, replayed.log);
    },
    [reset],
  );

  /** The connection is back, and the server has forgotten who only watched: ask to watch again. */
  const watchAgain = useCallback(async () => {
    const code = roomRef.current?.code;
    if (code === undefined) return;
    // Moves that come before the answer wait for the game they follow.
    const waiting: Move[] = (pendingRef.current = []);
    try {
      const reply: Reply<Watching> = await socket.emitWithAck("room:watch", { code });
      if (pendingRef.current !== waiting) return; // stopped watching, or lost the connection again
      if (reply.ok) watchAt(reply);
      else return leaveRoom(reply.error.code === "not-found" ? "The room you were watching is gone" : reply.error.message);
      for (const move of waiting) takeMove(move);
    } catch {
      return; // the connection went again: the next one asks
    } finally {
      if (pendingRef.current === waiting) pendingRef.current = null;
    }
  }, [leaveRoom, takeMove, watchAt]);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      if (watchingRef.current) void watchAgain();
      else void comeBack();
    };
    // The seat is kept for this player: `comeBack` takes it again when the connection returns.
    const onDisconnect = () => {
      awaySince.current ??= Date.now();
      stopComingBack();
      setConnected(false);
      liveCall.disconnected();
    };
    const onConnectError = (problem: Error) => {
      // Other failures say nothing on their own: a sleeping server fails every try until it is awake.
      if (problem.message === OLD_VERSION) setOutdated(true);
    };
    const onRoom = (updated: Room) => {
      setRoom(updated);
      keep((session) => ({ ...session, room: updated }));
    };
    const onClosed = ({ message }: { message: string }) => leaveRoom(message);
    // The server counts from when it sent this; close enough to when it arrives.
    const onClock = (view: ClockView | null) =>
      setClock(view && { playerId: view.playerId, removeAt: Date.now() + view.removeInMs, reason: view.reason, canExtend: view.canExtend });
    const onChat = (message: ChatMessage) => {
      setChatMessages((old) => [...old, message].slice(-CHAT_KEPT));
      // A bot line counts toward the limits whichever browser sent it, so they hold after a takeover.
      if (roomRef.current?.seats.some((seat) => seat.bot && seat.id === message.from)) chatter.current.heard(message.from, Date.now());
      // A bot may answer what a person wrote (never a voice message).
      const bots = botsHere();
      if (bots.length > 0 && !message.voice) botSay(chatter.current.reply(message, bots, Date.now()));
    };
    // What the server remembers replaces what this tab has; nothing (a restarted server) keeps what it has.
    const onChatHistory = (messages: ChatMessage[]) => setChatMessages((old) => (messages.length > 0 ? messages : old));
    const onReplaced = () => leaveRoom("Your seat was opened in another tab or browser, which has it now", { forget: false });
    const onStarted = (start: GameStart) => {
      const state = startOnlineGame(start);
      truthRef.current = { state, seq: 0 };
      setMissed(null);
      keep((session) => ({ ...session, game: { start, moves: [] } }));
      setTruth(truthRef.current);
      setLooking({});
      setGameNumber((n) => n + 1);
      reset(state, startingLog(state));
      const bots = botsHere();
      if (bots.length > 0) botSay(chatter.current.start(bots, Date.now()));
      setError(null);
    };
    const onMove = (move: Move) => {
      if (pendingRef.current) pendingRef.current.push(move);
      else takeMove(move);
    };
    const onLooking = ({ playerId, offerId }: OfferLook) =>
      setLooking((old) => {
        const next = { ...old };
        if (offerId === null) delete next[playerId];
        else next[playerId] = offerId;
        return next;
      });
    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.on("room:closed", onClosed);
    socket.on("seat:replaced", onReplaced);
    socket.on("room:clock", onClock);
    socket.on("offer:looking", onLooking);
    socket.on("chat:message", onChat);
    socket.on("chat:history", onChatHistory);
    socket.on("call:members", liveCall.onMembers);
    socket.on("call:signal", liveCall.onSignal);
    socket.on("disconnect", onDisconnect);
    socket.on("room:updated", onRoom);
    socket.on("game:started", onStarted);
    socket.on("game:move", onMove);
    mounted.current = true;
    setConnected(socket.connected);
    if (socket.connected) void comeBack();
    return () => {
      // Not when this effect only runs again (React's StrictMode): the server may already be giving the seat back.
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) stopComingBack();
      });
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
      socket.off("room:closed", onClosed);
      socket.off("seat:replaced", onReplaced);
      socket.off("room:clock", onClock);
      socket.off("offer:looking", onLooking);
      socket.off("chat:message", onChat);
      socket.off("chat:history", onChatHistory);
      socket.off("call:members", liveCall.onMembers);
      socket.off("call:signal", liveCall.onSignal);
      socket.off("disconnect", onDisconnect);
      socket.off("room:updated", onRoom);
      socket.off("game:started", onStarted);
      socket.off("game:move", onMove);
    };
  }, [comeBack, keep, leaveRoom, reset, stopComingBack, takeMove, watchAgain]);

  /** The seats this browser could go back to: kept, not open in a tab, and not the one this tab is in. */
  const findResumable = useCallback(async () => {
    const later = kept();
    if (!later || sessionRef.current || (storage() && loadSession(storage()!))) {
      offered.current = null;
      setResumable(null);
      return;
    }
    for (const { session } of keptSeats(later, Date.now())) {
      if (await seatLocks.current.heldElsewhere(session.room.code, session.seatId)) continue;
      offered.current = session;
      const seat = session.room.seats.find((s) => s.id === session.seatId);
      setResumable({ code: session.room.code, name: seat?.name ?? "", started: session.game !== null });
      return;
    }
    offered.current = null;
    setResumable(null);
  }, []);

  // Look when the page opens, when the player comes back to it, and after leaving a room.
  const inRoom = room !== null;
  useEffect(() => {
    if (inRoom || comingBack) return;
    void findResumable();
    const again = () => {
      if (document.visibilityState === "visible") void findResumable();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [inRoom, comingBack, findResumable]);

  // The time a seat is kept counts from when the tab was last used, not from the last move.
  useEffect(() => {
    const renew = () => {
      const later = kept();
      if (later && sessionRef.current) keepForLater(later, sessionRef.current, truthRef.current?.state.status === "finished", Date.now());
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") renew();
    };
    const locks = seatLocks.current;
    window.addEventListener("pagehide", renew);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", renew);
      document.removeEventListener("visibilitychange", hidden);
      // Gone to a game on one screen inside the page: the tab lives on, but no longer has the seat open.
      locks.release();
    };
  }, []);

  /** Takes the offered seat in this tab: the same way a refreshed tab comes back (`comeBack`). */
  const resume = useCallback(async () => {
    const session = offered.current;
    if (!session || backing.current) return;
    if (!(await seatLocks.current.hold(session.room.code, session.seatId))) {
      setError("That game is open in another tab. Go back to that tab, or close it first.");
      void findResumable();
      return;
    }
    const store = storage();
    if (store) saveSession(store, session);
    sessionRef.current = session;
    offered.current = null;
    setResumable(null);
    setError(null);
    setComingBack(true);
    if (socket.connected) void comeBack();
  }, [comeBack, findResumable]);

  const giveUpComingBack = useCallback(() => {
    leaveRoom(null, { forget: false });
    // A copy may be on its way: with a new connection the server takes the player for away, not back.
    socket.disconnect();
    socket.connect();
  }, [leaveRoom]);

  const forgetResumable = useCallback(() => {
    const session = offered.current;
    const later = kept();
    if (session && later) forgetSeat(later, session.room.code, session.seatId);
    void findResumable();
  }, [findResumable]);

  /** A refused join or watch: an error screen for a room that's gone, full or started; else a line under the form. */
  const refused = useCallback((reply: { error: { code: ErrorCode; message: string } }, roomCode: string | null) => {
    const found = roomCode === null ? null : joinProblem(reply.error.code, roomCode);
    setProblem(found);
    setError(found ? null : reply.error.message);
  }, []);

  /** The connection went before the server answered. */
  const noAnswer = useCallback(() => setError("The connection was lost before the server answered. Please try again."), []);

  /** For `room:join`: the same one for the same request, so a second try gets the seat that the first may have taken. */
  const ticket = useRef<{ for: string; id: string } | null>(null);

  const seatIn = useCallback(
    async (request: Promise<Reply<Joined & { game?: Rejoined["game"] }>>, roomCode: string | null) => {
      const reply = await request.catch(() => null);
      if (!reply) return noAnswer();
      if (!reply.ok) refused(reply, roomCode);
      else {
        ticket.current = null;
        seatAt(reply);
      }
    },
    [noAnswer, refused, seatAt],
  );

  /** Watches a room: its game so far is replayed at once, then every update and move comes in as for a player. */
  const watch = useCallback(
    async (code: string) => {
      const reply: Reply<Watching> | null = await socket.emitWithAck("room:watch", { code }).catch(() => null);
      if (!reply) return noAnswer();
      if (!reply.ok) {
        refused(reply, code);
        return;
      }
      sessionRef.current = null;
      setMe(null);
      setWatching(true);
      watchingRef.current = true;
      setError(null);
      setProblem(null);
      watchAt(reply);
    },
    [noAnswer, refused, watchAt],
  );

  const create = useCallback(
    (name: string, maxPlayers: number, visibility: RoomVisibility) =>
      seatIn(socket.emitWithAck("room:create", { name, maxPlayers, visibility }), null),
    [seatIn],
  );
  const join = useCallback(
    (code: string, name: string) => {
      const request = `${code} ${name}`;
      if (ticket.current?.for !== request) ticket.current = { for: request, id: newTicket() };
      return seatIn(socket.emitWithAck("room:join", { code, name, ticket: ticket.current.id }), code);
    },
    [seatIn],
  );

  const dismissProblem = useCallback(() => {
    setProblem(null);
    setError(null);
    goTo(HOME);
  }, []);
  const retry = useCallback(() => {
    setTries((n) => n + 1);
    retryNow();
  }, []);

  // The wait for the server moves on in stages: connecting, then waking up, then down (problems.ts).
  // A device that says it is offline isn't waiting for a server: it says so at once, and the count
  // starts again when the internet is back (the page then connects by itself, socket.ts).
  const online = useOnline();
  useEffect(() => {
    setWaitedMs(0);
    if (connected || !online) return;
    const timers = [WAKING_AFTER_MS, DOWN_AFTER_MS].map((ms) => setTimeout(() => setWaitedMs(ms), ms));
    return () => timers.forEach(clearTimeout);
  }, [connected, tries, online]);
  const server = serverWait(connected, waitedMs, online);

  // Without a connection these are refused at once. Kept for later, they would reach the
  // server before this tab has its seat back, and be lost without a word.
  const changeSettings = useCallback(async (settings: Partial<GameSettings>) => {
    if (!socket.connected) return setError(LOST);
    const reply = await socket.emitWithAck("room:settings", { settings });
    setError(reply.ok ? null : reply.error.message);
  }, []);

  const addBot = useCallback(async () => {
    if (!socket.connected) return setError(LOST);
    const reply = await socket.emitWithAck("room:addBot");
    setError(reply.ok ? null : reply.error.message);
  }, []);

  const removeBot = useCallback(async (seatId: PlayerId) => {
    if (!socket.connected) return setError(LOST);
    const reply = await socket.emitWithAck("room:removeBot", { seatId });
    setError(reply.ok ? null : reply.error.message);
  }, []);

  const start = useCallback(async () => {
    if (!socket.connected) return setError(LOST);
    const reply = await socket.emitWithAck("game:start");
    if (!reply.ok) setError(reply.error.message);
  }, []);

  const chooseColor = useCallback(async (color: string) => {
    if (!socket.connected) return setError(LOST);
    const reply = await socket.emitWithAck("seat:color", { color });
    setError(reply.ok ? null : reply.error.message);
  }, []);

  const leave = useCallback(() => {
    void socket.emitWithAck("room:leave");
    leaveRoom(null);
  }, [leaveRoom]);

  /** Send a move for this browser's player. The rules are asked first, to explain a refusal at once. */
  const act = useCallback(async (request: TurnActionType | GameAction) => {
    const action: GameAction = typeof request === "string" ? { type: request } : request;
    const current = truthRef.current;
    const player = meRef.current;
    if (!current || !player) return;
    if (!socket.connected || pendingRef.current) {
      setError(LOST);
      return;
    }
    const refused = actionRejection(current.state, player, action);
    if (refused) {
      setError(refused.reason);
      return;
    }
    setError(null);
    const reply = await socket.emitWithAck("game:move", { action });
    if (!reply.ok) setError(reply.error.message);
  }, []);

  // Only the room's bot runner plays for the bots: a move for a bot goes out with `as`.
  const sendForBot = useCallback(async (action: GameAction, botId: PlayerId) => {
    if (!socket.connected || pendingRef.current) return;
    const reply = await socket.emitWithAck("game:move", { action, as: botId });
    // Refused because the runner changed in the meantime (the new one plays on), or the game did (a bid a
    // moment after the auction closed; the bot thinks again on the new game): no one's problem.
    if (!reply.ok && !["not-allowed", "against-rules"].includes(reply.error.code)) console.error(`A bot's move was refused: ${reply.error.message}`);
  }, []);
  const botReading = useCallback((botId: PlayerId, offerId: number | null) => {
    if (socket.connected) socket.emit("offer:looking", { offerId, as: botId });
  }, []);
  useOnlineBots(outOfStep ? null : (truth?.state ?? null), busy, room, watching ? null : me, botMemories.current, sendForBot, botReading);

  // The address follows the seat: a room's link while in it (to copy and share), the online page after leaving.
  const roomCode = room?.code ?? null;
  const wasIn = useRef<string | null>(null);
  useEffect(() => {
    if (roomCode) goTo(roomPath(roomCode), { replace: true });
    else if (wasIn.current) goTo(HOME, { replace: true });
    wasIn.current = roomCode;
  }, [roomCode]);

  // Which offer this player has open, sent only when it changes.
  const lookingAt = useRef<number | null>(null);
  const lookAt = useCallback((offerId: number | null) => {
    if (lookingAt.current === offerId) return;
    lookingAt.current = offerId;
    socket.emit("offer:looking", { offerId });
  }, []);

  /** Give the player whose connection is lost the extra minute; the server says if it can't. */
  const extend = useCallback(async () => {
    const reply = await socket.emitWithAck("clock:extend");
    if (!reply.ok) setError(reply.error.message);
  }, []);

  /** Say something to the room; resolves to the server's reason for refusing it, or null. */
  const sendChat = useCallback(async (text: string) => {
    if (!socket.connected) return LOST;
    const reply = await socket.emitWithAck("chat:send", { text });
    return reply.ok ? null : reply.error.message;
  }, []);
  const sendVoice = useCallback(async (clip: { audio: ArrayBuffer; mime: string; ms: number }) => {
    if (!socket.connected) return LOST;
    const reply = await socket.emitWithAck("chat:voice", clip);
    return reply.ok ? null : reply.error.message;
  }, []);
  const setBlocked = useCallback((id: PlayerId, on: boolean) => {
    setBlockedPlayers((old) => {
      const next = withBlocked(old, id, on);
      saveBlocked(kept(), next);
      return next;
    });
  }, []);
  const report = useCallback<ChatSafety["report"]>(async (about) => {
    if (!socket.connected) return NOT_SENT;
    try {
      const reply = await socket.emitWithAck("chat:report", about);
      return reply.ok ? null : reply.error.message;
    } catch {
      return NOT_SENT; // the connection was lost before the answer
    }
  }, []);
  const draft = useRef("");
  const messages = useMemo(() => withoutBlocked(chatMessages, blocked, me), [chatMessages, blocked, me]);
  const safety: ChatSafety = { people: strangers(room?.seats ?? [], chatMessages, me), blocked, setBlocked, report };
  // A watcher reads the chat and can't write in it.
  const WATCHERS_DONT_WRITE = "Only players can write in the chat";
  const chat: ChatView | null = me
    ? { messages, me, draft, send: sendChat, sendVoice, call: liveCall, safety }
    : watching
      ? { messages, me: NOBODY, readOnly: true, send: async () => WATCHERS_DONT_WRITE, sendVoice: async () => WATCHERS_DONT_WRITE, call: liveCall, safety }
      : null;

  if (outdated) return { status: "outdated" };
  if (!room || (!me && !watching)) {
    return { status: "lobby", connected, comingBack, giveUpComingBack, resumable, resume, forgetResumable, error, problem, server, dismissProblem, retry, create, join, watch };
  }
  if (!truth || !view) return { status: "waiting", room, me, error, chooseColor, changeSettings, addBot, removeBot, start, leave, chat: chat! };

  const state = truth.state;
  const available = busy ? [] : availableActions(state, getCurrentPlayer(state).id).filter(isTurnActionType);
  const open = openKickVote(state);
  const kickView: Connections["kick"] = open && {
    playerId: open.playerId,
    votes: open.votes.length,
    needed: kickVoters(state, open.playerId).length,
    voted: me !== null && open.votes.includes(me),
    canVote: !busy && me !== null && availableActions(state, me).includes("voteKick"),
    vote: () => void act({ type: "voteKick" }),
  };
  return {
    status: "playing",
    me: me ?? NOBODY,
    watching,
    state,
    view,
    dice: playback.dice,
    rolling: playback.rolling,
    tumble: playback.tumble,
    busy,
    available,
    log: playback.log,
    gameNumber,
    celebrate: playback.celebrate,
    endCelebration: playback.endCelebration,
    error,
    outOfStep,
    seed: null,
    card: playback.card,
    van: playback.van,
    travel: playback.travel,
    effects: playback.effects,
    news: playback.news,
    dismissNews: playback.dismissNews,
    act,
    leaveGame: leave,
    looking,
    lookAt,
    // Online the server closes auctions when their countdown ends: no browser does.
    connections: { away: room.away, clock, extend: () => void extend(), kick: kickView },
    chat: chat!,
    away: missed && me && state.status === "playing" ? awaySummary(missed, state, me, clock?.playerId === me ? clock.removeAt : null) : null,
    dismissAway: () => setMissed(null),
  };
}
