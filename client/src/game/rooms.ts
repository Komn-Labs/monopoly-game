/**
 * The home page's small pure helpers (step 7.2): which listed room quick play
 * joins, how a listing reads, and the nickname this browser remembers.
 */
import { THEMES, type RoomListing } from "@game/shared";

/** Whether a person can still take a seat: a free one, or one a bot gives up. */
export function hasRoomForPerson(room: RoomListing): boolean {
  return !room.started && (room.players < room.maxPlayers || room.bots > 0);
}

/** The room quick play joins: the first public room that has room for a person (the server lists those first), or null. */
export function pickRoomToJoin(rooms: readonly RoomListing[]): RoomListing | null {
  return rooms.find(hasRoomForPerson) ?? null;
}

/**
 * What a listing says about its players: "2 of 4 players"; with bots, people
 * and bots apart: "2 players + 3 bots"; once the host has started, "in progress".
 */
export function describeListing(room: RoomListing): string {
  const people = room.players - room.bots;
  const who = room.bots === 0 ? null : `${people} ${people === 1 ? "player" : "players"} + ${room.bots} ${room.bots === 1 ? "bot" : "bots"}`;
  if (room.started) return `in progress, ${who ?? `${room.players} playing`}`;
  return who ?? `${room.players} of ${room.maxPlayers} players`;
}

/** The name of the room's board, or null for one this page doesn't know (the server and a page can be of different versions for a while). */
export const listedTheme = (room: RoomListing): string | null => THEMES.find((theme) => theme.id === room.themeId)?.name ?? null;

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
