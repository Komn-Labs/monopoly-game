/**
 * The messages between browsers and the server, typed once for both sides, so
 * a wrong message name or payload is a type error in the client and the server.
 *
 * The server never runs the rules (SPEC.md Part 2, C). It keeps rooms, orders
 * the moves and sends each one to everyone in the room with who sent it and a
 * fresh random value. Every browser applies the moves itself with
 * `applyAction`, so no message carries a game state.
 *
 * A request that can fail takes a reply callback as its last argument
 * (a Socket.IO acknowledgement) and is answered with a `Reply`.
 */
import type { GameAction } from "./actions.js";
import type { GameSettings } from "./config.js";
import type { PlayerId } from "./types.js";

/** A player's place in a room; the same fields `createGame` takes for a player. */
export interface Seat {
  /** Made by the server; the player's id in the game. */
  id: PlayerId;
  /** Unique in the room, ignoring case. */
  name: string;
  /** A PLAYER_COLORS value, unique in the room. */
  color: string;
}

/**
 * Who can find a room (SPEC.md Part 2, C2). A public room is in the room list
 * for anyone to join or watch; a private one is found only by its code or
 * link, so its code is longer and harder to guess.
 */
export type RoomVisibility = "public" | "private";

export const ROOM_VISIBILITIES: readonly RoomVisibility[] = ["public", "private"];

/** A room as everyone in it (players and watchers) sees it: the host's choices and the seats. */
export interface Room {
  /** Letters only: four for a public room ("KXBW"), six for a private one. */
  code: string;
  visibility: RoomVisibility;
  /** How many players this room takes, from MIN_PLAYERS to MAX_PLAYERS. */
  maxPlayers: number;
  /** In the order players joined. */
  seats: Seat[];
  /** The seat that runs the room: its creator, then the longest-seated player. */
  hostId: PlayerId;
  /** Whether the host has started the game; nobody can join after that. */
  started: boolean;
}

/** A public room as the room list shows it, to join or (once started) to watch. */
export interface RoomListing {
  code: string;
  /** The host's name. */
  host: string;
  players: number;
  maxPlayers: number;
  /** Started: nobody can join, but anyone can watch. */
  started: boolean;
}

/** Why the room store refused a request. */
export type RoomErrorReason =
  | "bad-settings"
  | "bad-name"
  | "name-taken"
  | "not-found"
  | "full"
  | "no-free-code"
  /** Too many wrong room codes from this connection lately; wait and try again. */
  | "too-many-guesses";

/** Why the server refused a request: a room reason, or one about the request itself. */
export type ErrorCode =
  | RoomErrorReason
  /** The message's payload has the wrong shape. */
  | "bad-message"
  /** The request needs a seat in a room, and the player has none. */
  | "not-in-room"
  /** The player already has a seat or is watching a room; leave that room first. */
  | "already-in-room"
  /** Only the host may do this. */
  | "not-host"
  /** The room's game has already started. */
  | "game-started"
  /** The room's game hasn't started yet. */
  | "game-not-started"
  /** Starting a game needs at least MIN_PLAYERS seats. */
  | "too-few-players"
  /** Something went wrong on the server. */
  | "server-error";

/** A refused request: a code for the program, a message to show the player. */
export interface ServerError {
  code: ErrorCode;
  message: string;
}

/** The answer to a request that can fail: what it gives back, or why it was refused. */
export type Reply<T extends object = object> = ({ ok: true } & T) | { ok: false; error: ServerError };

/** Sent to a request as its last argument; the server calls it once. */
export type ReplyTo<T extends object = object> = (reply: Reply<T>) => void;

/** What creating or joining a room gives back: the room and the player's own seat. */
export interface Joined {
  room: Room;
  seatId: PlayerId;
}

/**
 * What watching a room gives back: the room, and its game so far (null before
 * the host starts it). The watcher then gets every update and move, as the
 * players do, but has no seat and so can send no moves.
 */
export interface Watching {
  room: Room;
  game: { start: GameStart; moves: Move[] } | null;
}

/**
 * Sent to everyone in the room when the host starts the game. Each browser
 * starts the game with `startOnlineGame`, so all start from the same state.
 */
export interface GameStart {
  /** The players in turn order. */
  seats: Seat[];
  settings: Partial<GameSettings>;
  /**
   * Seeds the new game's generator, so every browser starts from the same
   * state. It predicts nothing: `applyMove` reseeds the generator from each
   * move's `random` before the move runs.
   */
  seed: string;
}

/** The server's random values are whole numbers from 0 up to (not including) this. */
export const MOVE_RANDOM_LIMIT = 2 ** 32;

/** A move as the server sends it to everyone in the room, the sender included. */
export interface Move {
  /** The move's place in the game: 1 for the first, then one more each time. */
  seq: number;
  /** Who sent it, from their connection: never from the message. */
  playerId: PlayerId;
  action: GameAction;
  /** A fresh random whole number, 0 ≤ random < MOVE_RANDOM_LIMIT: `applyMove` seeds the dice and cards this move needs from it. */
  random: number;
}

export interface ClientToServerEvents {
  "ping": () => void;
  /** Open a room with yourself in the first seat, as its host. */
  "room:create": (request: { name: string; maxPlayers: number; visibility: RoomVisibility }, reply: ReplyTo<Joined>) => void;
  /** Take the next seat in the room with this code (case and spaces don't matter). */
  "room:join": (request: { code: string; name: string }, reply: ReplyTo<Joined>) => void;
  /** Watch the room with this code, without a seat: public or private, started or not. */
  "room:watch": (request: { code: string }, reply: ReplyTo<Watching>) => void;
  /** Give up your seat, or stop watching. */
  "room:leave": (reply: ReplyTo) => void;
  /** The public rooms: those waiting for players first, then those being played. */
  "rooms:list": (reply: ReplyTo<{ rooms: RoomListing[] }>) => void;
  /** Host only: start the room's game with these changes to the default settings. */
  "game:start": (request: { settings: Partial<GameSettings> }, reply: ReplyTo) => void;
  /**
   * Send a move. `ok` means the server has put it in order; whether the rules
   * allow it is decided by every browser when it arrives as a `game:move`.
   */
  "game:move": (request: { action: GameAction }, reply: ReplyTo<{ seq: number }>) => void;
  /**
   * Which trade offer this player has open now (null: none), so its sender can
   * see it is being looked at. Not a move: nothing in the game changes.
   */
  "offer:looking": (request: { offerId: number | null }) => void;
}

export interface ServerToClientEvents {
  "pong": (serverTime: number) => void;
  /** The room changed: someone joined or left, the host changed, or the game started. */
  "room:updated": (room: Room) => void;
  /** The last player left, so the room closed; sent to its watchers, who are no longer watching. */
  "room:closed": (code: string) => void;
  /** The host started the game. */
  "game:started": (start: GameStart) => void;
  /** The next move, in order. */
  "game:move": (move: Move) => void;
  /** Another player opened a trade offer, or closed it (null). */
  "offer:looking": (look: OfferLook) => void;
}

/** Which trade offer a player has open (null: none). */
export interface OfferLook {
  playerId: PlayerId;
  offerId: number | null;
}
