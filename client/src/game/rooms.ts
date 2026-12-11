/**
 * The home page's small pure helpers (step 7.2): which listed room quick play
 * joins, how a listing reads, and the nickname this browser remembers.
 */
import type { RoomListing } from "@game/shared";

/** The room quick play joins: the first public room still taking players (the server lists those first), or null. */
export function pickRoomToJoin(rooms: readonly RoomListing[]): RoomListing | null {
  return rooms.find((room) => !room.started && room.players < room.maxPlayers) ?? null;
}

/** What a listing says about its players: "2 of 4 players", or "in progress" once the host has started. */
export function describeListing(room: RoomListing): string {
  return room.started ? `in progress, ${room.players} playing` : `${room.players} of ${room.maxPlayers} players`;
}

export const NICKNAME_KEY = "boardgame.nickname";

/** The part of `Storage` the nickname needs; tests pass a plain one. */
export type NicknameStorage = Pick<Storage, "getItem" | "setItem">;

/** The nickname this browser used last time, or "". */
export function loadNickname(storage: NicknameStorage | null): string {
  try {
    return storage?.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Remembers the nickname for next time (a browser with storage turned off just forgets it). */
export function saveNickname(storage: NicknameStorage | null, name: string): void {
  try {
    storage?.setItem(NICKNAME_KEY, name);
  } catch {
    // Storage full or off: the name is asked again next time.
  }
}
