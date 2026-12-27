/** What the overview says needs attention: fixed rules over the open rooms (docs/ADMIN.md, section 7). Pure. */
import type { Counts, LiveAnswer, Used } from "../../../server/src/adminApi.js";
import type { IconName } from "./Icon.js";
import { STATS_WORDS, lasted } from "./LivePage.js";
import { many, total, words } from "./numbers.js";
import type { PageName } from "./pages.js";

export interface Need {
  icon: IconName;
  what: string;
  why: string;
  /** The page that shows more of it, if one does. */
  look: PageName | null;
}

/** A room that could start and hasn't for this long. */
export const WAITS_LONG_MS = 10 * 60_000;
/** A limit is close from here on. */
export const CLOSE_TO_LIMIT = 0.8;

export const isClose = ({ now, most }: Used): boolean => now >= most * CLOSE_TO_LIMIT;

/** `reports`: those of today and yesterday (UTC), by reason; null: not known. */
export function needsOf({ rooms, maxRooms, stats, now, saved, counted }: LiveAnswer, reports: Counts | null = null): Need[] {
  const needs: Need[] = [];
  if (STATS_WORDS[stats].bad) needs.push({ icon: "flag", what: "Numbers are being lost", why: STATS_WORDS[stats].words, look: "server" });
  const reported = reports ? total(reports) : 0;
  if (reported > 0) needs.push({ icon: "flag", what: `${many(reported, "report")} about players since yesterday`, why: "Read them in Discord: here only the reason is counted.", look: "server" });
  if (isClose({ now: rooms.length, most: maxRooms })) {
    needs.push({ icon: "rooms", what: `${rooms.length} of ${maxRooms} rooms are open`, why: "When all are, nobody can open another.", look: "live" });
  }
  if (isClose(saved)) {
    needs.push({ icon: "server", what: `${usedWords(saved)} saved changes are used today`, why: "When all are, games go on, but a restart can lose what changed, until 00:00 UTC.", look: "server" });
  }
  // At the limit itself `stats` says so.
  if (isClose(counted) && stats !== "full") {
    needs.push({ icon: "server", what: `${usedWords(counted)} rows for statistics are used today`, why: "When all are, nothing more is counted until 00:00 UTC.", look: "server" });
  }
  for (const { code, openedAt, game, players } of rooms) {
    if (!game && openedAt !== null && now - openedAt >= WAITS_LONG_MS && players.length > 1) {
      needs.push({ icon: "clock", what: `Room ${code} was opened ${lasted(now - openedAt)} ago and hasn’t started`, why: `It has enough players (${players.length}), but the host hasn’t pressed Start.`, look: "live" });
    }
    if (!game || game.finished) continue;
    for (const { name, bot, here, playing } of players) {
      if (!bot && !here && playing?.turn && !playing.out) {
        needs.push({ icon: "live", what: `${name} is away, and it is their turn`, why: `Room ${code}. If they don’t come back, the game soon goes on without them.`, look: "live" });
      }
    }
  }
  return needs;
}

/** What was looked at and is well. */
export const FINE = ({ rooms, maxRooms }: LiveAnswer): string => `Looked at: rooms that wait long, players away on their turn, players’ reports, the stats database, and the limits (${many(rooms.length, "room is", "rooms are")} open, there is room for ${maxRooms}).`;
export const usedWords = ({ now, most }: Used): string => `${words(now)} of ${words(most)}`;
