/**
 * Rooms: players gather in a room before (and while) they play online.
 * Once the host starts the game, the room puts the players' moves in order
 * and gives each a fresh random value; it never runs the rules (SPEC.md
 * Part 2, C): every browser does, with `applyMove`.
 *
 * A room is public (in the room list) or private (found only by its code),
 * and anyone who can find it can watch it (SPEC.md Part 2, C2).
 *
 * Plain code with no Socket.IO, so it can be tested on its own; the socket
 * handlers call it. Rooms live only in memory and are gone when the server
 * restarts (SPEC.md Part 2, C: "What the server keeps").
 */
import { randomInt, randomUUID } from "node:crypto";
import {
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  MOVE_RANDOM_LIMIT,
  PLAYER_COLORS,
  ROOM_VISIBILITIES,
  gameStartProblem,
  isGameAction,
  isSettingsChange,
  type ErrorCode,
  type GameStart,
  type Move,
  type Room,
  type RoomErrorReason,
  type RoomListing,
  type RoomVisibility,
  type Seat,
  type Watching,
} from "@game/shared";

/**
 * Room codes are read aloud and typed by friends, so they leave out letters
 * that look like digits (I, O) and use no digits at all.
 */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
/**
 * A public room's code is short, to read aloud; anyone can find the room in
 * the list anyway. A private room's code is its only protection, so it is
 * longer: 24⁶, about 190 million codes, against a few wrong guesses a minute
 * (`GuessLimit`).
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
}

/** A started game: how it began and every move so far, in order. */
interface Game {
  start: GameStart;
  moves: Move[];
}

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
  private readonly makeCode: (length: number) => string;
  private readonly makeId: () => string;
  private readonly makeSeed: () => string;
  private readonly makeRandom: () => number;

  constructor(options: RoomStoreOptions = {}) {
    this.makeCode = options.makeCode ?? randomRoomCode;
    this.makeId = options.makeId ?? randomUUID;
    this.makeSeed = options.makeSeed ?? randomUUID;
    this.makeRandom = options.makeRandom ?? (() => randomInt(MOVE_RANDOM_LIMIT));
  }

  /** Opens a room with its creator in the first seat, as its host. */
  create(name: string, maxPlayers: number, visibility: RoomVisibility): { room: Room; seat: Seat } {
    if (!ROOM_VISIBILITIES.includes(visibility)) {
      throw new RoomError("bad-settings", "A room must be public or private");
    }
    if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
      throw new RoomError(
        "bad-settings",
        `Max players must be a whole number from ${MIN_PLAYERS} to ${MAX_PLAYERS}`,
      );
    }
    const seat = this.newSeat(name, []);
    const room: Room = {
      code: this.freeCode(ROOM_CODE_LENGTHS[visibility]),
      visibility,
      maxPlayers,
      seats: [seat],
      hostId: seat.id,
      started: false,
    };
    this.rooms.set(room.code, room);
    return { room, seat };
  }

  /** Takes the next seat in the room with this code. */
  join(code: string, name: string): { room: Room; seat: Seat } {
    const room = this.find(code);
    if (room.started) throw new RoomError("game-started", `The game in room ${room.code} has already started`);
    if (room.seats.length >= room.maxPlayers) {
      throw new RoomError("full", `Room ${room.code} is full`);
    }
    const seat = this.newSeat(name, room.seats);
    room.seats.push(seat);
    return { room, seat };
  }

  /**
   * Watching a room: anyone with its code can, before or during the game. A
   * watcher has no seat, so the room refuses their moves; they get the game
   * so far and then every move, as the players do.
   */
  watch(code: string): Watching {
    const room = this.find(code);
    const game = this.games.get(room.code);
    return { room, game: game ? { start: game.start, moves: [...game.moves] } : null };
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
        maxPlayers: room.maxPlayers,
        started: room.started,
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
    const next = room.seats[0];
    if (!next) {
      this.rooms.delete(room.code);
      this.games.delete(room.code);
      return undefined;
    }
    if (room.hostId === playerId) room.hostId = next.id;
    return room;
  }

  /**
   * The host starts the room's game with these changes to the default
   * settings. The seats, in the order they joined, become the players in turn
   * order. Nobody can join after this.
   */
  start(code: string, playerId: string, settings: unknown): GameStart {
    const room = this.find(code);
    this.seatOf(room, playerId);
    if (room.hostId !== playerId) throw new RoomError("not-host", "Only the host can start the game");
    if (room.started) throw new RoomError("game-started", "The game has already started");
    if (room.seats.length < MIN_PLAYERS) {
      throw new RoomError("too-few-players", `A game needs at least ${MIN_PLAYERS} players`);
    }
    if (!isSettingsChange(settings)) throw new RoomError("bad-message", "Those settings aren't valid");
    const start: GameStart = { seats: room.seats.map((seat) => ({ ...seat })), settings: { ...settings }, seed: this.makeSeed() };
    const problem = gameStartProblem(start);
    if (problem) throw new RoomError("bad-settings", problem);
    room.started = true;
    this.games.set(room.code, { start, moves: [] });
    return start;
  }

  /**
   * Puts a player's move next in the game's order, with a fresh random value.
   * Only the shape of the action is checked: whether the rules allow it is
   * decided by every browser when it applies the move.
   */
  move(code: string, playerId: string, action: unknown): Move {
    const room = this.find(code);
    this.seatOf(room, playerId);
    const game = this.games.get(room.code);
    if (!game) throw new RoomError("game-not-started", "The game hasn't started yet");
    if (!isGameAction(action)) throw new RoomError("bad-message", "That isn't a move in this game");
    const move: Move = { seq: game.moves.length + 1, playerId, action, random: this.makeRandom() };
    game.moves.push(move);
    return move;
  }

  /** How the room's game began, and its moves in order; undefined before it starts. */
  game(code: string): { start: GameStart; moves: readonly Move[] } | undefined {
    return this.games.get(normalizeRoomCode(code));
  }

  get(code: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(code));
  }

  /** How many rooms are open. */
  get size(): number {
    return this.rooms.size;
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
    const name = rawName.trim();
    if (!name) throw new RoomError("bad-name", "Please enter a name");
    if (name.length > MAX_NAME_LENGTH) {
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
