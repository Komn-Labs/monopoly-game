/** What the overview says needs attention: fixed rules over the open rooms (docs/ADMIN.md, section 7). Pure. */
import type { LiveAnswer } from "../../../server/src/adminApi.js";
import type { IconName } from "./Icon.js";
import { STATS_WORDS, lasted } from "./LivePage.js";
import { many } from "./numbers.js";

export interface Need {
  icon: IconName;
  what: string;
  why: string;
  /** Whether it can be looked at on Live. */
  live: boolean;
}

/** A room that could start and hasn't for this long. */
export const WAITS_LONG_MS = 10 * 60_000;
/** A limit is close from here on. */
export const CLOSE_TO_LIMIT = 0.8;

export function needsOf({ rooms, maxRooms, stats, now }: LiveAnswer): Need[] {
  const needs: Need[] = [];
  if (STATS_WORDS[stats].bad) needs.push({ icon: "flag", what: "Numbers are being lost", why: STATS_WORDS[stats].words, live: false });
  if (rooms.length >= maxRooms * CLOSE_TO_LIMIT) {
    needs.push({ icon: "rooms", what: `${rooms.length} of ${maxRooms} rooms are open`, why: "When all are, nobody can open another.", live: true });
  }
  for (const { code, openedAt, game, players } of rooms) {
    if (!game && openedAt !== null && now - openedAt >= WAITS_LONG_MS && players.length > 1) {
      needs.push({ icon: "clock", what: `Room ${code} was opened ${lasted(now - openedAt)} ago and hasn’t started`, why: `It has enough players (${players.length}), but the host hasn’t pressed Start.`, live: true });
    }
    if (!game || game.finished) continue;
    for (const { name, bot, here, playing } of players) {
      if (!bot && !here && playing?.turn && !playing.out) {
        needs.push({ icon: "live", what: `${name} is away, and it is their turn`, why: `Room ${code}. If they don’t come back, the game soon goes on without them.`, live: true });
      }
    }
  }
  return needs;
}

/** What was looked at and is well. */
export const FINE = ({ rooms, maxRooms }: LiveAnswer): string => `Looked at: rooms that wait long, players away on their turn, the stats database, and the number of rooms (${many(rooms.length, "is", "are")} open, there is room for ${maxRooms}).`;
