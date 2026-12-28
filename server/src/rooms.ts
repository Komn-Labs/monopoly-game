/**
 * Rooms: players gather in a room before (and while) they play online.
 * Once the host starts the game, the room puts the players' moves in order
 * and gives each a fresh random value. A move the engine refuses isn't taken
 * (SPEC.md Part 2, C); every browser applies the others itself, with `applyMove`.
 *
 * A room is public (in the room list) or private (found only by its code),
 * and anyone who can find it can watch it (SPEC.md Part 2, C2).
 *
 * Each seat has a secret token, so its player can come back to it after a
 * refresh or a lost connection (`rejoin`).
 *
 * Rooms live in memory, and each change is saved (saving.ts) before the method
 * that makes it returns, so before anyone hears of it: a method that changes a
 * room ends with `save`. After a restart `loadSaved` opens them again. A game
 * that couldn't be saved is opened again from a browser's own copy (`restore`).
 *
 * Plain code with no connections, so it can be tested on its own; the socket
 * handlers call it.
 */
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Used } from "./adminApi.js";
import type { Found, RoomTimes, SavedRooms } from "./saving.js";
import type { Signer } from "./signing.js";
import { cleanChat, cleanName } from "./text.js";
import type { CheckedVoice } from "./voice.js";
import {
  CHAT_HISTORY,
  DEFAULT_SETTINGS,
  MAX_CHAT_LENGTH,
  REPORT_MESSAGES,
  MAX_NAME_LENGTH,
  VOICE_HISTORY,
  MAX_PLAYERS,
  MIN_PLAYERS,
  MOVE_RANDOM_LIMIT,
  PLAYER_COLORS,
  ROOM_VISIBILITIES,
  gameStartProblem,
  isGameAction,
  onlineSettingsProblem,
  pickBotName,
  isSettingsChange,
  type ChatMessage,
  type ErrorCode,
  SERVER_ID,
  applyMove,
  isServerActionType,
  plainAction,
  startOnlineGame,
  type GameAction,
  type GameEvent,
  type GameSettings,
  type GameSoFar,
  type GameStart,
  type GameState,
  type Move,
  type PlayerId,
  type Rejoined,
  type Room,
  type RoomErrorReason,
  type RoomListing,
  type RoomRules,
  type RoomVisibility,
  type Seat,
  type Watching,
} from "@game/shared";

/**
 * Room codes are read aloud and typed by friends, so they leave out letters
 * that look like digits (I, O) and use no digits at all.
 */
/** The house rules in these settings: all but the room's size, the defaults where none is given. */
function rulesOf(settings: Partial<GameSettings>): RoomRules {
  const { maxPlayers: _size, ...rules } = { ...DEFAULT_SETTINGS, ...settings };
  return rules;
}

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
/**
 * A public room's code is short, to read aloud; anyone can find the room in
 * the list anyway. A private room's code is its only protection, so it is
 * longer: 24⁶, about 190 million codes, against a few wrong guesses a minute
 * from one connection (`GuessLimit`) and from one address (addresses.ts).
 */
export const ROOM_CODE_LENGTHS: Readonly<Record<RoomVisibility, number>> = { public: 4, private: 6 };

export type { Room, RoomErrorReason, Seat };

/** A request the room can't accept; `message` can be shown to the player. */
export class RoomError extends Error {
  constructor(
    readonly reason: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RoomError";
  }
}

export interface RoomStoreOptions {
  /** Makes a room code of this many letters; tests pass their own to force a clash. */
  makeCode?: (length: number) => string;
  /** Makes a player id; tests pass their own for readable ids. */
  makeId?: () => string;
  /** Makes a game's seed; tests pass their own. */
  makeSeed?: () => string;
  /** Makes a move's random value, 0 ≤ value < MOVE_RANDOM_LIMIT; tests pass their own. */
  makeRandom?: () => number;
  /** Makes a seat's secret token; tests pass their own. */
  makeToken?: () => string;
  /** A random number from 0 up to (not including) 1, for a bot's name; tests pass their own. */
  makeFloat?: () => number;
  /** Signs moves and derives tokens, so copies of a game can be checked after a restart (signing.ts); none: copies are trusted. */
  signer?: Signer;
  /** The most rooms open at once; a new one is refused after that. */
  maxRooms?: number;
  /** The most bytes of recordings kept, in all rooms together; the oldest are let go first. */
  maxKeptSound?: number;
  /** Where rooms are saved; none: a restart forgets them. */
  saved?: SavedRooms;
}

/**
 * What fits in the server's 128 MB, which all rooms share (SPEC.md Part 2, D),
 * with room to spare for reading a restored game: a room takes about 0.5 MB
 * after 2,000 moves (measured in Node), besides its recordings.
 */
export const MAX_ROOMS = 100;
/** The recordings kept for newcomers, in all rooms together: 40 of the longest, or hundreds of short ones. */
export const MAX_KEPT_SOUND_BYTES = 16_000_000;

/** A seat and its secret token: what creating, joining or coming back gives. */
export interface Seated {
  room: Room;
  seat: Seat;
  token: string;
}

/**
 * A started game: how it began, every move so far in order, and the game
 * those moves make. The server follows the game only to know whom it waits
 * for (the turn clock), when an auction runs out, and that a move is allowed:
 * one the rules refuse isn't put in the list (`addMove`).
 */
interface Game extends GameSoFar {
  state: GameState;
  /** How often the turn has gone round the table, from 1: only to show it (admin.ts). */
  round: number;
  /** When its last move came, or it began (ms): only to show it; null: before this server started. */
  movedAt: number | null;
  /** What happened last, oldest first: only to show it. In memory only: a restart makes it again from the moves, without the times. */
  happened: readonly Happened[];
}

/** An event of a game, the round it was in and when (null: before this server started). */
export interface Happened {
  event: GameEvent;
  round: number;
  at: number | null;
}

/** The last events kept beside each game. */
export const KEPT_EVENTS = 60;

/** Whether a round began between the two: the turn passed to a player who sits earlier, or to the same one. */
export const roundBegins = (before: GameState, after: GameState): boolean =>
  after.turn.number > before.turn.number && after.currentPlayerIndex <= before.currentPlayerIndex;

/** The game goes on from here. `at`: when the move came; null: before this server started. */
function goOn(game: Game, state: GameState, events: readonly GameEvent[], at: number | null): void {
  const { round } = game;
  if (roundBegins(game.state, state)) game.round++;
  game.state = state;
  game.movedAt = at;
  // The turn passes at the end of a move: what came before that was still in the old round.
  const turnPassed = events.findIndex(({ type }) => type === "turnStarted");
  const happened = events.map((event, i) => ({ event, round: turnPassed >= 0 && i >= turnPassed ? game.round : round, at }));
  game.happened = [...game.happened, ...happened].slice(-KEPT_EVENTS);
}

/** A game followed from its start through `moves`. */
function follow(start: GameStart, moves: readonly Move[]): Game {
  const game: Game = { start, moves: [], state: startOnlineGame(start), round: 1, movedAt: null, happened: [] };
  for (const move of moves) followMove(game, move);
  return game;
}

/**
 * Adds a move that was sent before (a saved or restored game) to the server's
 * copy, as every browser does. Games from before issue #243 have moves the rules
 * refused in their lists: these keep their number and change nothing.
 */
function followMove(game: Game, move: Move): void {
  const result = applyMove(game.state, move);
  game.moves.push(move);
  if (result.ok) goOn(game, result.state, result.events, null);
}

/** 24 random bytes: guessing a token is hopeless. */
const randomToken = () => randomBytes(24).toString("base64url");

/** A new room code is tried this many times before giving up. */
const CODE_ATTEMPTS = 100;

export function randomRoomCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/** What a player types may have spaces or small letters: "abcd " finds ABCD. */
export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly games = new Map<string, Game>();
  /** Each room's seat tokens, by seat id. Never sent to anyone but the seat's own player. */
  private readonly tokens = new Map<string, Map<PlayerId, string>>();
  /** Each room's tickets, with the seat each was used for (`join`). In memory only: they matter for the seconds after a lost answer. */
  private readonly tickets = new Map<string, Map<string, PlayerId>>();
  /** Each room's latest chat messages, and how many it has had. */
  private readonly chats = new Map<string, { messages: ChatMessage[]; count: number }>();
  /** Since when nobody has been connected to each room without anyone. */
  private readonly emptySince = new Map<string, number>();
  /** When each room was opened and its game began, for the admin page only: no player is sent them. */
  private readonly times = new Map<string, RoomTimes>();
  /** The rooms opened from storage since the start: what was saved of them may be old. */
  private readonly reopened = new Set<string>();
  private readonly saved: SavedRooms | undefined;
  private unsaved: () => void = () => {};
  /** Rooms with messages that storage doesn't have yet. */
  private readonly unsavedChats = new Set<string>();
  private readonly makeCode: (length: number) => string;
  private readonly makeId: () => string;
  private readonly makeSeed: () => string;
  private readonly makeRandom: () => number;
  private readonly makeToken: () => string;
  private readonly makeFloat: () => number;
  private readonly signer: Signer | undefined;
  readonly maxRooms: number;
  private readonly maxKeptSound: number;

  constructor(options: RoomStoreOptions = {}) {
    this.signer = options.signer;
    this.saved = options.saved;
    this.maxRooms = options.maxRooms ?? MAX_ROOMS;
    this.maxKeptSound = options.maxKeptSound ?? MAX_KEPT_SOUND_BYTES;
    this.makeCode = options.makeCode ?? randomRoomCode;
    this.makeId = options.makeId ?? randomUUID;
    this.makeSeed = options.makeSeed ?? randomUUID;
    this.makeRandom = options.makeRandom ?? (() => randomInt(MOVE_RANDOM_LIMIT));
    this.makeToken = options.makeToken ?? randomToken;
    this.makeFloat = options.makeFloat ?? (() => randomInt(2 ** 30) / 2 ** 30);
  }

  /**
   * After a restart: opens the saved rooms again, with everyone away until
   * they come back. A room nobody had been connected to for `emptyForMs` is
   * deleted, and so is one that can't be opened: it must not stop the others.
   * `expired` hears of each deleted room with a game, while it is still there.
   */
  loadSaved(emptyForMs: number, expired: (code: string) => void = () => {}): Room[] {
    const opened: Room[] = [];
    for (const found of this.saved?.load() ?? []) {
      const { code } = found;
      try {
        const { emptySince } = found.saved;
        if (typeof emptySince === "number" && Date.now() - emptySince >= emptyForMs) {
          if (found.saved.start) {
            this.openSaved(found);
            expired(code);
          }
          this.close(code);
        } else opened.push(this.openSaved(found));
      } catch (error) {
        console.error(`The saved room ${code} can't be opened, so it is deleted:`, error);
        this.unsaved();
        this.close(code);
      }
    }
    return opened;
  }

  /** Rows written today to save the rooms; null: they aren't saved. */
  get savedToday(): Used | null {
    return this.saved?.used ?? null;
  }

  /** `tell` hears, once for each room, that a restart would lose something of it, or lost it. */
  whenUnsaved(tell: () => void): void {
    this.unsaved = tell;
    if (this.saved) this.saved.unsaved = tell;
  }

  private openSaved({ code, saved, chat, moves }: Found): Room {
    const { start, tokens, emptySince } = saved;
    checkRoom(saved.room);
    const { seats } = saved.room;
    if (saved.room.code !== code || !seats.every(isSeat) || !seats.some((seat) => !seat.bot && seat.id === saved.room.hostId)) {
      throw new Error("its code, seats or host are wrong");
    }
    if (start) checkGame(start, moves, saved.room.maxPlayers);
    else if (moves.length > 0) throw new Error("it has moves, but its game never began");
    const room: Room = {
      ...saved.room,
      settings: rulesOf(saved.room.settings),
      started: start !== null,
      away: seats.filter((seat) => !seat.bot).map((seat) => seat.id),
    };
    this.updateRunner(room);
    if (start) this.games.set(code, follow(start, moves));
    this.tokens.set(code, new Map(tokens));
    if (chat) this.chats.set(code, chat);
    if (emptySince !== null) this.emptySince.set(code, emptySince);
    this.times.set(code, { openedAt: timeOr(saved.openedAt), beganAt: timeOr(saved.beganAt) });
    this.rooms.set(code, room);
    this.reopened.add(code);
    this.save(code);
    return room;
  }

  /** Saves the room as it is now; what hasn't changed isn't written. */
  private save(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (!this.allAway(code)) this.emptySince.delete(code);
    else if (!this.emptySince.has(code)) this.emptySince.set(code, Date.now());
    if (!this.saved) return;
    const { away: _away, botRunner: _runner, ...kept } = room;
    const game = this.games.get(code);
    this.saved.room(code, {
      room: kept,
      tokens: [...this.tokens.get(code)!],
      start: game?.start ?? null,
      emptySince: this.emptySince.get(code) ?? null,
      ...this.timesOf(code),
    });
    if (game) this.saved.moves(code, game.moves);
    if (this.unsavedChats.has(code) && this.saved.chat(code, this.chats.get(code)!)) this.unsavedChats.delete(code);
  }

  private checkSpace(): void {
    if (this.rooms.size >= this.maxRooms) {
      throw new RoomError("server-busy", "The server has too many rooms open right now; please try again in a while");
    }
  }

  /** Opens a room with its creator in the first seat, as its host. */
  create(name: string, maxPlayers: number, visibility: RoomVisibility): Seated {
    if (!ROOM_VISIBILITIES.includes(visibility)) {
      throw new RoomError("bad-settings", "A room must be public or private");
    }
    if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
      throw new RoomError(
        "bad-settings",
        `Max players must be a whole number from ${MIN_PLAYERS} to ${MAX_PLAYERS}`,
      );
    }
    this.checkSpace();
    const seat = this.newSeat(name, []);
    const room: Room = {
      code: this.freeCode(ROOM_CODE_LENGTHS[visibility]),
      visibility,
      maxPlayers,
      seats: [seat],
      hostId: seat.id,
      settings: rulesOf({}),
      started: false,
      away: [],
    };
    this.rooms.set(room.code, room);
    this.times.set(room.code, { openedAt: Date.now(), beganAt: null });
    this.tokens.set(room.code, new Map());
    const token = this.giveToken(room, seat.id);
    this.save(room.code);
    return { room, seat, token };
  }

  /**
   * Takes the next seat in the room with this code. A room full of people and
   * bots still takes a person: the most recently added bot gives up its seat.
   * `ticket`: the browser's own, for `seatWithTicket`.
   */
  join(code: string, name: string, ticket?: string): Seated {
    const room = this.find(code);
    if (room.started) throw new RoomError("game-started", `The game in room ${room.code} has already started`);
    const newestBot = room.seats.map((seat) => seat.bot === true).lastIndexOf(true);
    if (room.seats.length >= room.maxPlayers && newestBot === -1) {
      throw new RoomError("full", `Room ${room.code} is full`);
    }
    // Checked first, so a refused name leaves the bot where it is.
    const others = room.seats.length >= room.maxPlayers ? room.seats.filter((_, i) => i !== newestBot) : room.seats;
    const seat = this.newSeat(name, others);
    if (others !== room.seats) room.seats.splice(newestBot, 1);
    room.seats.push(seat);
    this.updateRunner(room);
    const token = this.giveToken(room, seat.id);
    if (ticket !== undefined) {
      const tickets = this.tickets.get(room.code) ?? new Map<string, PlayerId>();
      this.tickets.set(room.code, tickets.set(ticket, seat.id));
    }
    this.save(room.code);
    return { room, seat, token };
  }

  /** The token of the seat already taken with this ticket, for `rejoin`; undefined if there is none. */
  seatWithTicket(code: string, ticket: string): string | undefined {
    const key = normalizeRoomCode(code);
    const seatId = this.tickets.get(key)?.get(ticket);
    return seatId === undefined ? undefined : this.tokens.get(key)?.get(seatId);
  }

  /**
   * A player's connection was lost: the seat is kept, marked away, for the
   * player to come back to with `rejoin`. Returns the room, or undefined if
   * the player wasn't in it.
   */
  disconnect(code: string, playerId: PlayerId): Room | undefined {
    const room = this.get(code);
    if (!room?.seats.some((seat) => seat.id === playerId)) return undefined;
    if (!room.away.includes(playerId)) room.away.push(playerId);
    this.updateRunner(room);
    this.save(room.code);
    return room;
  }

  /**
   * Keeps the room's bot runner right (docs/BOTS.md, section 8): the current
   * one stays while it is a connected person; otherwise the longest-seated
   * connected person takes over, or nobody does (it is left out until a
   * person is back). A room without bots has no runner.
   */
  private updateRunner(room: Room): void {
    if (!room.seats.some((seat) => seat.bot)) {
      delete room.botRunner;
      return;
    }
    const here = (seat: Seat) => !seat.bot && !room.away.includes(seat.id);
    if (room.seats.some((seat) => seat.id === room.botRunner && here(seat))) return;
    const next = room.seats.find(here);
    if (next) room.botRunner = next.id;
    else delete room.botRunner;
  }

  /** Whether the player's seat is still marked away. */
  isAway(code: string, playerId: PlayerId): boolean {
    return this.get(code)?.away.includes(playerId) ?? false;
  }

  /** Whether the room has a person connected (not away): a bot has no connection. */
  hasPersonHere(code: string): boolean {
    const room = this.get(code);
    return room !== undefined && room.seats.some((seat) => !seat.bot && !room.away.includes(seat.id));
  }

  /** Runs what a player asked for; what is saved of it counts for their address (addresses.ts). */
  countingFor(source: string, run: () => void): void {
    if (this.saved) this.saved.countingFor(source, run);
    else run();
  }

  /** Whether every person in the room is away: nobody is connected (a bot has no connection). */
  allAway(code: string): boolean {
    const room = this.get(code);
    return room !== undefined && room.seats.every((seat) => seat.bot || room.away.includes(seat.id));
  }

  /**
   * Back to a seat after a refresh or a lost connection, with its secret
   * token: the seat is no longer away, and the player gets the game so far to
   * replay. A wrong token is refused, so nobody else can take the seat.
   * `moves` is how many moves the browser has. With fewer here (the last ones
   * weren't saved before a restart) the room is "not found", so the browser
   * sends its longer copy (`restore`) and the game doesn't go back in time.
   * `proven`: the seat that this token is for (`provesSeat`). In a game that
   * another browser opened again the server doesn't know the token yet: a
   * browser with moves then sends its copy, to be compared (`restore`), and
   * one with none, whose connection was lost as the game began, just gets its seat.
   */
  rejoin(code: string, token: string, moves = 0, proven?: PlayerId): Rejoined {
    const room = this.find(code);
    const tokens = this.tokens.get(room.code)!;
    const unknown = proven !== undefined && moves === 0 && room.started && !tokens.has(proven) && room.seats.some((seat) => seat.id === proven && !seat.bot);
    if (unknown) tokens.set(proven, token);
    const seatId = [...tokens].find(([, t]) => t === token)?.[0];
    if (typeof token !== "string" || !seatId) throw new RoomError("not-in-room", `You don't have a seat in room ${room.code}`);
    if ((this.games.get(room.code)?.moves.length ?? 0) < moves) {
      throw new RoomError("not-found", `The game in room ${room.code} isn't all here`);
    }
    room.away = room.away.filter((id) => id !== seatId);
    this.updateRunner(room);
    this.save(room.code);
    return { room, seatId, token, game: this.gameSoFar(room.code) };
  }

  /**
   * Whether this token is the one this server gives that seat. With a key it is
   * worked out from the code and the seat, so it holds even if the server lost the room.
   */
  provesSeat(code: string, seatId: unknown, token: unknown): boolean {
    if (typeof code !== "string" || typeof seatId !== "string" || typeof token !== "string") return false;
    const key = normalizeRoomCode(code);
    return this.signer ? this.signer.tokenIsValid(key, seatId, token) : this.tokens.get(key)?.get(seatId) === token;
  }

  /**
   * After a server restart, from a browser's copy of its room (SPEC.md Part
   * 2, C), when the room wasn't saved, or not all of it. The first browser back opens the room again: the same code, seats,
   * host and game, every other seat away until its player comes back. A later
   * browser is checked against the room: the same start, and moves that agree
   * as far as both go. A browser may have missed the last moves, or have
   * some the room lacks (the first one back may have missed them): the room
   * takes the longer list, and `added` are the moves to send to the others.
   * Moves that differ end the game (`moves-differ`): nobody can tell which is
   * right. The server can't tell by the moves themselves that they are the
   * game's (it no longer remembers its random values): their signatures prove it (signing.ts).
   * `mayOpen` throws if this browser may not open a room now; `opened`: it did.
   */
  restore(backup: unknown, mayOpen: () => void = () => {}): { rejoined: Rejoined; added: Move[]; opened: boolean } {
    const { room: saved, seatId, token, game } = checkBackup(backup);
    const code = normalizeRoomCode(saved.code);
    this.checkSigned(code, seatId, token, game);
    const room = this.rooms.get(code);
    // Saved before its game began, and not since: the copy has the game, also if this player joined later than that.
    const sameRoom = () => game.start.seats.some((seat) => this.tokens.get(code)!.has(seat.id));
    const lobby = room && !room.started && this.reopened.has(code) && sameRoom();
    if (!room || lobby) {
      // A signed copy of an old game can be sent again and again: no more rooms than fit in memory. (In place of a lobby it is no new one.)
      if (!lobby) {
        this.checkSpace();
        mayOpen();
      }
      // Before anything changes: if the engine fails on the copy, there must be no room without its game.
      const followed = follow(game.start, game.moves);
      // The copy doesn't say when the game began, and only a room that was saved knows when it was opened.
      const times: RoomTimes = { openedAt: lobby ? this.timesOf(code).openedAt : null, beganAt: null };
      if (lobby) this.close(code);
      const restored: Room = {
        code,
        visibility: saved.visibility,
        maxPlayers: saved.maxPlayers,
        seats: game.start.seats.map((seat) => ({ ...seat })),
        hostId: game.start.seats.some((seat) => seat.id === saved.hostId) ? saved.hostId : seatId,
        settings: rulesOf(game.start.settings),
        started: true,
        away: game.start.seats.filter((seat) => !seat.bot).map((seat) => seat.id).filter((id) => id !== seatId),
      };
      this.updateRunner(restored);
      this.rooms.set(code, restored);
      this.times.set(code, times);
      this.games.set(code, followed);
      this.tokens.set(code, new Map([[seatId, token]]));
      this.save(code);
      return { rejoined: { room: restored, seatId, token, game: this.gameSoFar(code) }, added: [], opened: true };
    }

    const kept = this.games.get(code);
    if (!kept || JSON.stringify(kept.start) !== JSON.stringify(game.start)) {
      // The code was given to a new room after the restart: this game is gone.
      throw new RoomError("not-found", `The game in room ${code} is gone; another room has its code now`);
    }
    const tokens = this.tokens.get(code)!;
    const known = tokens.get(seatId);
    if (!room.seats.some((seat) => seat.id === seatId) || (known !== undefined && known !== token)) {
      throw new RoomError("not-in-room", `You don't have a seat in room ${code}`);
    }
    const shared = Math.min(kept.moves.length, game.moves.length);
    for (let i = 0; i < shared; i++) {
      if (JSON.stringify(kept.moves[i]) !== JSON.stringify(game.moves[i])) {
        throw new RoomError(
          "moves-differ",
          `After the server restarted, the players' copies of the game in room ${code} differ from move ${i + 1}, so the game can't go on`,
        );
      }
    }
    const added = game.moves.slice(kept.moves.length);
    // All or none: a move the engine fails on must not leave half of them behind.
    const longer: Game = { ...kept, moves: [...kept.moves] };
    for (const move of added) followMove(longer, move);
    this.games.set(code, longer);
    tokens.set(seatId, token);
    room.away = room.away.filter((id) => id !== seatId);
    this.updateRunner(room);
    this.save(code);
    return { rejoined: { room, seatId, token, game: this.gameSoFar(code) }, added, opened: false };
  }

  /**
   * With a key, a copy of a game is accepted only if this server made it: the
   * start and every move carry its signature, and the token is the seat's own.
   * Nobody can then restore made-up moves, or take a seat that isn't theirs.
   */
  private checkSigned(code: string, seatId: PlayerId, token: string, game: GameSoFar): void {
    const signer = this.signer;
    if (!signer) return;
    const fake = (what: string) => new RoomError("bad-copy", `That copy of the game wasn't made by this server (${what})`);
    if (!signer.tokenIsValid(code, seatId, token)) throw fake("the seat's token");
    if (!signer.startIsValid(code, game.start)) throw fake("how the game began");
    for (const move of game.moves) {
      if (!signer.moveIsValid(code, game.start.seed, move)) throw fake(`move ${move.seq}`);
    }
  }

  /** Closes a room at once, with its game: nobody can come back to it. */
  close(code: string): void {
    const key = normalizeRoomCode(code);
    this.rooms.delete(key);
    this.games.delete(key);
    this.tokens.delete(key);
    this.tickets.delete(key);
    this.chats.delete(key);
    this.unsavedChats.delete(key);
    this.emptySince.delete(key);
    this.times.delete(key);
    this.reopened.delete(key);
    this.saved?.forget(key);
  }

  /**
   * A player says something to the room. The text is cleaned (line breaks and
   * other control characters become spaces, runs of spaces one) and refused if
   * it isn't text, is empty or is too long. Returns the message to send on.
   */
  chat(code: string, playerId: PlayerId, text: unknown): ChatMessage {
    const room = this.find(code);
    const seat = this.seatOf(room, playerId);
    if (typeof text !== "string") throw new RoomError("bad-message", "A message must be some text");
    // A very long text is refused before the work of cleaning it.
    if (text.length > MAX_CHAT_LENGTH * 8) throw new RoomError("bad-message", `Messages can be at most ${MAX_CHAT_LENGTH} characters`);
    const clean = cleanChat(text);
    if (clean === "") throw new RoomError("bad-message", "Write something to send");
    if ([...clean].length > MAX_CHAT_LENGTH) {
      throw new RoomError("bad-message", `Messages can be at most ${MAX_CHAT_LENGTH} characters`);
    }
    return this.addChat(room.code, { id: 0, from: seat.id, name: seat.name, text: clean, at: Date.now() });
  }

  /** Numbers the message and keeps it with the room's latest; the sound of all but the latest VOICE_HISTORY voice messages is let go. */
  private addChat(code: string, draft: ChatMessage): ChatMessage {
    const chat = this.chats.get(code) ?? { messages: [], count: 0 };
    this.chats.set(code, chat);
    const message = { ...draft, id: ++chat.count };
    chat.messages.push(message);
    if (chat.messages.length > CHAT_HISTORY) chat.messages.splice(0, chat.messages.length - CHAT_HISTORY);
    let kept = 0;
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const old = chat.messages[i]!;
      if (!old.voice?.audio) continue;
      if (++kept > VOICE_HISTORY) chat.messages[i] = { ...old, voice: { ...old.voice, audio: null } };
    }
    if (message.voice) this.letOldSoundGo();
    this.unsavedChats.add(code);
    this.save(code);
    return message;
  }

  /** Keeps the recordings of all rooms within `maxKeptSound`: the newest stay. Everyone there has heard them already. */
  private letOldSoundGo(): void {
    const kept = [...this.chats.values()]
      .flatMap(({ messages }) => messages.map((message, index) => ({ messages, index, message })))
      .filter(({ message }) => message.voice?.audio)
      .sort((a, b) => b.message.at - a.message.at || b.message.id - a.message.id);
    let bytes = 0;
    for (const { messages, index, message } of kept) {
      const voice = message.voice!;
      bytes += voice.audio!.byteLength;
      if (bytes > this.maxKeptSound) messages[index] = { ...message, voice: { ...voice, audio: null } };
    }
  }

  /** A player sends a voice message (already checked by `checkVoice`). Returns the message to send on. */
  chatVoice(code: string, playerId: PlayerId, voice: CheckedVoice): ChatMessage {
    const room = this.find(code);
    const seat = this.seatOf(room, playerId);
    const message: ChatMessage = {
      id: 0,
      from: seat.id,
      name: seat.name,
      text: "",
      voice: { mime: voice.mime, ms: voice.ms, audio: voice.audio },
      at: Date.now(),
    };
    return this.addChat(room.code, message);
  }

  /** The room's latest messages, oldest first (empty if none, or no such room). */
  chatHistory(code: string): ChatMessage[] {
    return [...(this.chats.get(normalizeRoomCode(code))?.messages ?? [])];
  }

  /**
   * What the room knows of a person someone reports: their name and their latest
   * messages, with the one it is about. Someone who left is known by what they wrote.
   */
  reported(code: string, playerId: unknown, messageId: unknown): { name: string; messages: ChatMessage[]; about: ChatMessage | undefined } {
    const room = this.find(code);
    const seat = room.seats.find((one) => one.id === playerId);
    const theirs = this.chatHistory(room.code).filter((message) => message.from === playerId);
    const name = seat?.name ?? theirs.at(-1)?.name;
    if (name === undefined) throw new RoomError("bad-message", "That player isn't in this room");
    if (seat?.bot) throw new RoomError("not-allowed", "That is a computer player");
    const about = theirs.find((message) => message.id === messageId);
    const latest = theirs.slice(-REPORT_MESSAGES);
    return { name, messages: about && !latest.includes(about) ? [about, ...latest.slice(1)] : latest, about };
  }

  /**
   * Watching a room: anyone with its code can, before or during the game. A
   * watcher has no seat, so the room refuses their moves; they get the game
   * so far and then every move, as the players do.
   */
  watch(code: string): Watching {
    const room = this.find(code);
    return { room, game: this.gameSoFar(room.code) };
  }

  /**
   * The public rooms, for the room list: those still taking players first
   * (to join), then those being played (to watch). Private rooms are never
   * listed. Oldest first in each group.
   */
  list(): RoomListing[] {
    const listing = [...this.rooms.values()]
      .filter((room) => room.visibility === "public")
      .map((room): RoomListing => ({
        code: room.code,
        host: room.seats.find((seat) => seat.id === room.hostId)!.name,
        players: room.seats.length,
        bots: room.seats.filter((seat) => seat.bot).length,
        maxPlayers: room.maxPlayers,
        started: room.started,
        themeId: room.settings.themeId,
      }));
    return [...listing.filter((room) => !room.started), ...listing.filter((room) => room.started)];
  }

  /**
   * Frees a player's seat. The last player out closes the room, and its code
   * can be used again. If the host leaves, the longest-seated player takes over.
   * During a game the player's moves are no longer accepted; the game itself
   * goes on (rejoining is step 6.5).
   * Returns the room if it is still open, undefined if it closed or the player
   * wasn't in it.
   */
  leave(code: string, playerId: string): Room | undefined {
    const room = this.get(code);
    if (!room) return undefined;
    const index = room.seats.findIndex((seat) => seat.id === playerId);
    if (index === -1) return undefined;
    room.seats.splice(index, 1);
    room.away = room.away.filter((id) => id !== playerId);
    this.tokens.get(room.code)?.delete(playerId);
    for (const [ticket, seatId] of this.tickets.get(room.code) ?? []) if (seatId === playerId) this.tickets.get(room.code)!.delete(ticket);
    // The host's role never passes to a bot, and a room with only bots left in it closes.
    const next = room.seats.find((seat) => !seat.bot);
    if (!next) {
      this.close(room.code);
      return undefined;
    }
    if (room.hostId === playerId) room.hostId = next.id;
    this.updateRunner(room);
    this.save(room.code);
    return room;
  }

  /** The host adds a computer player before the start: the next seat, a random name nobody has, the first free colour. */
  addBot(code: string, playerId: PlayerId): Room {
    const room = this.hostOf(code, playerId, "add a bot");
    if (room.seats.length >= room.maxPlayers) throw new RoomError("full", `Room ${room.code} is full`);
    const name = pickBotName(room.seats.map((seat) => seat.name), this.makeFloat);
    room.seats.push({ ...this.newSeat(name, room.seats), bot: true });
    this.updateRunner(room);
    this.save(room.code);
    return room;
  }

  /** The host takes a bot out of its seat before the start. */
  removeBot(code: string, playerId: PlayerId, botId: unknown): Room {
    const room = this.hostOf(code, playerId, "remove a bot");
    const index = room.seats.findIndex((seat) => seat.bot && seat.id === botId);
    if (index === -1) throw new RoomError("bad-message", "That seat isn't a bot");
    room.seats.splice(index, 1);
    this.updateRunner(room);
    this.save(room.code);
    return room;
  }

  /** The room, if this player is its host and the game hasn't started: else the refusal. */
  private hostOf(code: string, playerId: PlayerId, what: string): Room {
    const room = this.find(code);
    this.seatOf(room, playerId);
    if (room.hostId !== playerId) throw new RoomError("not-host", `Only the host can ${what}`);
    if (room.started) throw new RoomError("game-started", "The game has already started");
    return room;
  }

  /**
   * Who sends a move or a look: the connection's own seat, or, with `as`, a bot
   * of this room, which only the room's bot runner may speak for.
   */
  speaker(code: string, playerId: PlayerId, as: unknown): PlayerId {
    if (as === undefined) return playerId;
    const room = this.find(code);
    if (typeof as !== "string" || !room.seats.some((seat) => seat.bot && seat.id === as)) {
      throw new RoomError("not-allowed", "That isn't a computer player in this room");
    }
    if (room.botRunner !== playerId) throw new RoomError("not-allowed", "Only the room's bot runner can play for the bots");
    return as;
  }

  /** A player picks their colour while the room waits. Everyone else's stays as it is. */
  setColor(code: string, playerId: string, color: unknown): Room {
    const room = this.find(code);
    const seat = this.seatOf(room, playerId);
    if (room.started) throw new RoomError("game-started", "The game has already started");
    if (typeof color !== "string" || !PLAYER_COLORS.some((c) => c.value === color)) {
      throw new RoomError("bad-message", "That isn't one of the colours");
    }
    const holder = room.seats.find((s) => s.color === color);
    if (holder && holder.id !== playerId) throw new RoomError("color-taken", `${holder.name} already has that colour`);
    seat.color = color;
    this.save(room.code);
    return room;
  }

  /**
   * The host changes the room's house rules or its size before the start.
   * Each value must be one the host may choose, and the size can't drop below
   * the seats already taken. Returns the room, for everyone to see.
   */
  changeSettings(code: string, playerId: string, change: unknown): Room {
    const room = this.find(code);
    this.seatOf(room, playerId);
    if (room.hostId !== playerId) throw new RoomError("not-host", "Only the host can change the settings");
    if (room.started) throw new RoomError("game-started", "The game has already started");
    if (!isSettingsChange(change)) throw new RoomError("bad-message", "Those settings aren't valid");
    const problem = onlineSettingsProblem(change);
    if (problem) throw new RoomError("bad-settings", problem);
    const { maxPlayers = room.maxPlayers, ...rules } = change;
    if (maxPlayers < room.seats.length) {
      throw new RoomError("bad-settings", `${room.seats.length} players are already in the room`);
    }
    room.maxPlayers = maxPlayers;
    room.settings = { ...room.settings, ...rules };
    this.save(room.code);
    return room;
  }

  /**
   * The host starts the room's game with the room's settings, as everyone in
   * it sees them. The seats, in the order they joined, become the players in
   * turn order. Nobody can join after this.
   */
  start(code: string, playerId: string): GameStart {
    const room = this.find(code);
    this.seatOf(room, playerId);
    if (room.hostId !== playerId) throw new RoomError("not-host", "Only the host can start the game");
    if (room.started) throw new RoomError("game-started", "The game has already started");
    if (room.seats.length < MIN_PLAYERS) {
      throw new RoomError("too-few-players", `A game needs at least ${MIN_PLAYERS} players`);
    }
    const settings: GameSettings = { ...room.settings, maxPlayers: room.maxPlayers };
    const start: GameStart = { seats: room.seats.map((seat) => ({ ...seat })), settings, seed: this.makeSeed() };
    const problem = gameStartProblem(start);
    if (problem) throw new RoomError("bad-settings", problem);
    if (this.signer) start.sig = this.signer.signStart(room.code, start);
    room.started = true;
    this.games.set(room.code, { ...follow(start, []), movedAt: Date.now() });
    this.times.set(room.code, { ...this.timesOf(room.code), beganAt: Date.now() });
    this.save(room.code);
    return start;
  }

  /**
   * Puts a player's move next in the game's order, with a fresh random value.
   * A move the rules refuse now is refused here, with the engine's reason: it
   * gets no number, and nobody else hears of it.
   */
  move(code: string, playerId: string, action: unknown): Move {
    const room = this.find(code);
    this.seatOf(room, playerId);
    if (!isGameAction(action)) throw new RoomError("bad-message", "That isn't a move in this game");
    // Online the server removes players and ends auctions when their time runs out: nobody else may.
    if (isServerActionType(action.type) || action.type === "closeAuction") {
      throw new RoomError("server-only", "Only the server can do that");
    }
    return this.addMove(room.code, playerId, plainAction(action));
  }

  /** The server's own move (removing a player, closing an auction, opening a vote), sent as SERVER_ID. Refused by the rules like any other. */
  serverMove(code: string, action: GameAction): Move {
    return this.addMove(this.find(code).code, SERVER_ID, action);
  }

  /**
   * The host's role passes to the next seat still in the game when the host
   * is taken out of it (kicked, or not playing), so a room that still has
   * players always has a host who is one of them. Returns the room if the
   * host changed.
   */
  rehost(code: string): Room | undefined {
    const room = this.get(code);
    const state = this.games.get(normalizeRoomCode(code))?.state;
    if (!room || !state) return undefined;
    const out = (id: PlayerId) => state.players.some((p) => p.id === id && p.removed !== null);
    if (!out(room.hostId)) return undefined;
    const next = room.seats.find((seat) => !seat.bot && !out(seat.id));
    if (!next) return undefined;
    room.hostId = next.id;
    this.save(room.code);
    return room;
  }

  /** How the room's game began, and its moves in order; undefined before it starts. */
  game(code: string): { start: GameStart; moves: readonly Move[] } | undefined {
    const game = this.games.get(normalizeRoomCode(code));
    return game && { start: game.start, moves: game.moves };
  }

  /** The game as the room's moves have made it; undefined before it starts. */
  followed(code: string): { state: GameState; round: number } | undefined {
    const game = this.games.get(normalizeRoomCode(code));
    return game && { state: game.state, round: game.round };
  }

  /** What happened last in the room's game, and when its last move came: only for the people who run the game (admin.ts). */
  latestOf(code: string): Pick<Game, "movedAt" | "happened"> {
    return this.games.get(normalizeRoomCode(code)) ?? { movedAt: null, happened: [] };
  }

  /** Since when nobody has been connected to the room (ms); null while someone is. */
  emptySinceOf(code: string): number | null {
    return this.emptySince.get(normalizeRoomCode(code)) ?? null;
  }

  /** When the room was opened and its game began; null where nobody knows. */
  timesOf(code: string): RoomTimes {
    return this.times.get(normalizeRoomCode(code)) ?? { openedAt: null, beganAt: null };
  }

  private addMove(code: string, playerId: PlayerId, action: GameAction): Move {
    const game = this.games.get(code);
    if (!game) throw new RoomError("game-not-started", "The game hasn't started yet");
    const move: Move = { seq: game.moves.length + 1, playerId, action, random: this.makeRandom() };
    // Before it is in the list: a move that is refused, or that the engine fails on, must leave nothing behind.
    const result = applyMove(game.state, move);
    if (!result.ok) throw new RoomError("against-rules", result.reason);
    if (this.signer) move.sig = this.signer.signMove(code, game.start.seed, move);
    game.moves.push(move);
    goOn(game, result.state, result.events, Date.now());
    // All of it: how the game began may not have been saved yet, and without that its moves are no use.
    this.save(code);
    return move;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(code));
  }

  /** Every open room, private ones too, oldest first: only for the people who run the game (admin.ts). */
  all(): Room[] {
    return [...this.rooms.values()];
  }

  /** How many rooms are open. */
  get size(): number {
    return this.rooms.size;
  }

  /** A copy of the room's game so far, which later moves don't change; null before the start. */
  private gameSoFar(code: string): GameSoFar | null {
    const game = this.games.get(code);
    return game ? { start: game.start, moves: [...game.moves] } : null;
  }

  private giveToken(room: Room, seatId: PlayerId): string {
    const token = this.signer ? this.signer.tokenFor(room.code, seatId) : this.makeToken();
    this.tokens.get(room.code)!.set(seatId, token);
    return token;
  }

  private find(code: string): Room {
    const room = this.get(code);
    if (!room) throw new RoomError("not-found", `There is no room with the code ${normalizeRoomCode(code)}`);
    return room;
  }

  private seatOf(room: Room, playerId: string): Seat {
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) throw new RoomError("not-in-room", `You aren't in room ${room.code}`);
    return seat;
  }

  /** A seat with a checked name and the first colour nobody in the room has. */
  private newSeat(rawName: string, others: readonly Seat[]): Seat {
    if (typeof rawName !== "string" || rawName.length > MAX_NAME_LENGTH * 8) {
      throw new RoomError("bad-name", `Names can be at most ${MAX_NAME_LENGTH} characters`);
    }
    const name = cleanName(rawName);
    if (!name) throw new RoomError("bad-name", "Please enter a name");
    if ([...name].length > MAX_NAME_LENGTH) {
      throw new RoomError("bad-name", `Names can be at most ${MAX_NAME_LENGTH} characters`);
    }
    if (others.some((seat) => seat.name.toLowerCase() === name.toLowerCase())) {
      throw new RoomError("name-taken", `Someone in this room is already called ${name}`);
    }
    // There are more colours than seats, so one is always free.
    const color = PLAYER_COLORS.find((c) => !others.some((seat) => seat.color === c.value))!.value;
    return { id: this.makeId(), name, color };
  }

  /** A code no open room has, so a code is never shared by two rooms at once. */
  private freeCode(length: number): string {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const code = this.makeCode(length);
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError("no-free-code", "Couldn't find a free room code; please try again");
  }
}

/** Wrong room codes a connection may try in GUESS_WINDOW_MS before it must wait. */
export const MAX_WRONG_GUESSES = 10;
export const GUESS_WINDOW_MS = 60_000;

/**
 * Limits one connection's wrong room codes, so nobody can find private rooms
 * by trying codes (SPEC.md Part 2, C2). After MAX_WRONG_GUESSES wrong codes in
 * GUESS_WINDOW_MS, every code is refused, right or wrong, until the oldest of
 * them is a window old: answering a right code would still give it away.
 */
export class GuessLimit {
  private wrong: number[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  /** Runs a lookup by room code; a "not-found" counts as a wrong guess. */
  check<T>(lookup: () => T): T {
    const now = this.now();
    this.wrong = this.wrong.filter((time) => now - time < GUESS_WINDOW_MS);
    if (this.wrong.length >= MAX_WRONG_GUESSES) {
      throw new RoomError("too-many-guesses", "Too many wrong room codes; please wait a minute and try again");
    }
    try {
      return lookup();
    } catch (error) {
      if (error instanceof RoomError && error.reason === "not-found") this.wrong.push(now);
      throw error;
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A time from storage; null in a room saved before times were (14.1). */
const timeOr = (time: unknown): number | null => (typeof time === "number" ? time : null);

const badBackup = (what: string) => new RoomError("bad-message", `That copy of the room can't be used: ${what}`);

const isSeat = (seat: unknown): seat is Seat =>
  isRecord(seat) && typeof seat.id === "string" && typeof seat.name === "string" && typeof seat.color === "string";

/** Refuses a room, from a browser or from storage, whose code, kind, size or host can't be right. */
function checkRoom(room: unknown): asserts room is Room {
  if (!isRecord(room)) throw badBackup("it is incomplete");
  const { code, visibility, maxPlayers, hostId } = room;
  if (
    typeof code !== "string" ||
    !Object.entries(ROOM_CODE_LENGTHS).some(
      ([kind, length]) => kind === visibility && normalizeRoomCode(code).length === length,
    ) ||
    ![...normalizeRoomCode(code)].every((letter) => ROOM_CODE_ALPHABET.includes(letter)) ||
    typeof maxPlayers !== "number" ||
    !Number.isInteger(maxPlayers) ||
    maxPlayers < MIN_PLAYERS ||
    maxPlayers > MAX_PLAYERS ||
    typeof hostId !== "string"
  ) {
    throw badBackup("the room's code, kind or size");
  }
}

/** Refuses a game, from a browser or from storage, that can't have begun like that, or whose moves aren't moves in order. */
function checkGame(start: unknown, moves: unknown, maxPlayers: number): asserts start is GameStart {
  if (
    !isRecord(start) ||
    typeof start.seed !== "string" ||
    !isSettingsChange(start.settings) ||
    !Array.isArray(start.seats) ||
    !start.seats.every(isSeat)
  ) {
    throw badBackup("how the game began");
  }
  const gameStart = start as unknown as GameStart;
  if (gameStartProblem(gameStart) || gameStart.seats.length > maxPlayers) throw badBackup("how the game began");
  if (
    !Array.isArray(moves) ||
    !moves.every(
      (move, i) =>
        isRecord(move) &&
        move.seq === i + 1 &&
        typeof move.playerId === "string" &&
        isGameAction(move.action) &&
        Number.isInteger(move.random) &&
        (move.random as number) >= 0 &&
        (move.random as number) < MOVE_RANDOM_LIMIT,
    )
  ) {
    throw badBackup("its moves");
  }
}

/** A browser's copy of its room, checked for shape: a made-up one must be refused, not crash the server. */
function checkBackup(value: unknown): { room: Room; seatId: PlayerId; token: string; game: GameSoFar } {
  if (!isRecord(value) || !isRecord(value.game)) throw badBackup("it is incomplete");
  const { room, seatId, token, game } = value;
  if (typeof seatId !== "string" || typeof token !== "string" || !token) throw badBackup("no seat or token");
  checkRoom(room);
  const { start, moves } = game;
  checkGame(start, moves, room.maxPlayers);
  if (!start.seats.some((seat) => seat.id === seatId)) throw new RoomError("not-in-room", "You don't have a seat in that game");
  return { room: { ...room, code: normalizeRoomCode(room.code) }, seatId, token, game: { start, moves: moves as Move[] } };
}
