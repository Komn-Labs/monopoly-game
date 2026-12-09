/**
 * Rooms: players gather in a room before (and while) they play online.
 *
 * Plain code with no Socket.IO, so it can be tested on its own; the socket
 * handlers call it. Rooms live only in memory and are gone when the server
 * restarts (SPEC.md Part 2, C: "What the server keeps").
 */
import { randomInt, randomUUID } from "node:crypto";
import { MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, PLAYER_COLORS } from "@game/shared";

/**
 * Room codes are read aloud and typed by friends, so they leave out letters
 * that look like digits (I, O) and use no digits at all.
 */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 4;

export interface Seat {
  /** Made by the server; the player's id in the game. */
  id: string;
  /** Unique in the room, ignoring case. */
  name: string;
  /** A PLAYER_COLORS value, unique in the room. */
  color: string;
}

export interface Room {
  code: string;
  /** How many players this room takes, from MIN_PLAYERS to MAX_PLAYERS. */
  maxPlayers: number;
  /** In the order players joined. */
  seats: Seat[];
  /** The seat that runs the room: its creator, then the longest-seated player. */
  hostId: string;
}

export type RoomErrorReason = "bad-settings" | "bad-name" | "name-taken" | "not-found" | "full" | "no-free-code";

/** A request the room can't accept; `message` can be shown to the player. */
export class RoomError extends Error {
  constructor(
    readonly reason: RoomErrorReason,
    message: string,
  ) {
    super(message);
    this.name = "RoomError";
  }
}

export interface RoomStoreOptions {
  /** Makes a room code; tests pass their own to force a clash. */
  makeCode?: () => string;
  /** Makes a player id; tests pass their own for readable ids. */
  makeId?: () => string;
}

/** A new room code is tried this many times before giving up. */
const CODE_ATTEMPTS = 100;

export function randomRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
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
  private readonly makeCode: () => string;
  private readonly makeId: () => string;

  constructor(options: RoomStoreOptions = {}) {
    this.makeCode = options.makeCode ?? randomRoomCode;
    this.makeId = options.makeId ?? randomUUID;
  }

  /** Opens a room with its creator in the first seat. */
  create(name: string, maxPlayers: number): { room: Room; seat: Seat } {
    if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
      throw new RoomError(
        "bad-settings",
        `Max players must be a whole number from ${MIN_PLAYERS} to ${MAX_PLAYERS}`,
      );
    }
    const seat = this.newSeat(name, []);
    const room: Room = { code: this.freeCode(), maxPlayers, seats: [seat], hostId: seat.id };
    this.rooms.set(room.code, room);
    return { room, seat };
  }

  /** Takes the next seat in the room with this code. */
  join(code: string, name: string): { room: Room; seat: Seat } {
    const room = this.find(code);
    if (room.seats.length >= room.maxPlayers) {
      throw new RoomError("full", `Room ${room.code} is full`);
    }
    const seat = this.newSeat(name, room.seats);
    room.seats.push(seat);
    return { room, seat };
  }

  /**
   * Frees a player's seat. The last player out closes the room, and its code
   * can be used again. If the host leaves, the longest-seated player takes over.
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
      return undefined;
    }
    if (room.hostId === playerId) room.hostId = next.id;
    return room;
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
  private freeCode(): string {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const code = this.makeCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError("no-free-code", "Couldn't find a free room code; please try again");
  }
}
