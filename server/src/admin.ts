/**
 * The admin page's server side (docs/ADMIN.md): who may ask, and what is
 * answered. It only looks: nothing here changes a room or a game. All it can
 * change is the owner's own links for posts (stats/links.ts).
 *
 * One secret, `ADMIN_KEY`, opens it. The Worker checks it before anything
 * reaches the game server (worker.ts). Without a good key set, the admin page's
 * addresses answer as if they didn't exist. Wrong guesses aren't counted: nobody guesses
 * a random key of this length, and it would mean keeping addresses.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { totalValue, type Room } from "@game/shared";
import type { AdminPath, LiveAnswer, LivePlayer, LiveRoom, OneRoomAnswer } from "./adminApi.js";
import type { Countries } from "./countries.js";
import type { RoomStore } from "./rooms.js";
import { MAX_ROWS_A_DAY } from "./saving.js";
import { HISTORY_PATHS } from "./stats/history.js";
import { MAX_STATS_ROWS_A_DAY, type Stats } from "./stats/stats.js";

/** The addresses that need the key (also in wrangler.jsonc, `run_worker_first`). */
export const ADMIN_API = "/admin/api/";
const LIVE: AdminPath = "/admin/api/live";
const LINKS: AdminPath = "/admin/api/links";
const PATHS: readonly string[] = [LIVE, ...HISTORY_PATHS];
/** One room: `/admin/api/live/ABCD`. */
const ONE_ROOM = /^\/admin\/api\/live\/([A-Z]{4,8})$/;

export const SHORTEST_ADMIN_KEY = 24;

/** Why there is no admin page with this key, for the log; null when there is one. */
export function adminKeyProblem(key: string | undefined): string | null {
  if (!key) return "ADMIN_KEY is not set, so there is no admin page";
  return key.length < SHORTEST_ADMIN_KEY ? `ADMIN_KEY must be at least ${SHORTEST_ADMIN_KEY} characters, so there is no admin page` : null;
}

/** Why a request gets no answer; null when it may go on. `given`: its Authorization header. */
export function adminRefusal(key: string | undefined, method: string, path: string, given: string | null): { status: number; text: string } | null {
  if (!key || adminKeyProblem(key)) return { status: 404, text: "Not found" };
  if (!sameText(given ?? "", `Bearer ${key}`)) return { status: 401, text: "Wrong key" };
  if (!PATHS.includes(path) && !ONE_ROOM.test(path)) return { status: 404, text: "Not found" };
  const allowed = path === LINKS ? ["GET", "POST", "DELETE"] : ["GET"];
  return allowed.includes(method) ? null : { status: 405, text: `Only ${allowed.join(", ")}` };
}

/** Compared by their hashes, which are always as long as each other: the time it takes says nothing about the key, not even its length. */
function sameText(a: string, b: string): boolean {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
}

/** What the game server itself answers: one room, or all of them (the past days are the Worker's, stats/history.ts). */
export function adminAnswer(path: string, store: RoomStore, countries: Countries, connections: number, stats?: Pick<Stats, "check" | "used">): LiveAnswer | OneRoomAnswer {
  const code = ONE_ROOM.exec(path)?.[1];
  return code ? oneRoomAnswer(store, countries, code) : liveAnswer(store, countries, connections, stats);
}

/** One room and its game as they are now. A room that has closed is no error: it can close while someone looks. */
export function oneRoomAnswer(store: RoomStore, countries: Countries, code: string): OneRoomAnswer {
  const now = Date.now();
  const room = store.get(code);
  const followed = store.followed(code);
  if (!room) return { now, room: null, game: null, happened: [] };
  if (!followed) return { now, room: liveRoom(store, countries, room), game: null, happened: [] };
  const { rng, decks, history, ...game } = followed.state;
  return { now, room: liveRoom(store, countries, room), game, happened: [...store.latestOf(code).happened] };
}

/** Every open room as it is now. `connections`: how many pages are connected. `stats`: none, when this server has no stats database. */
export function liveAnswer(store: RoomStore, countries: Countries, connections: number, stats?: Pick<Stats, "check" | "used">): LiveAnswer {
  const rooms = store.all().map((room) => liveRoom(store, countries, room));
  const order = ({ game }: LiveRoom) => (!game ? 2 : game.finished ? 1 : 0);
  return {
    now: Date.now(),
    connections,
    maxRooms: store.maxRooms,
    stats: stats?.check() ?? "none",
    saved: store.savedToday ?? { now: 0, most: MAX_ROWS_A_DAY },
    counted: stats?.used ?? { now: 0, most: MAX_STATS_ROWS_A_DAY },
    rooms: rooms.sort((a, b) => order(a) - order(b)),
  };
}

function liveRoom(store: RoomStore, countries: Countries, room: Room): LiveRoom {
  const { code, visibility, maxPlayers } = room;
  const { openedAt, beganAt } = store.timesOf(code);
  const followed = store.followed(code);
  const person = (seat: { id: string; name: string; color: string; bot?: true }): Omit<LivePlayer, "playing"> => ({
    id: seat.id,
    name: seat.name,
    color: seat.color,
    bot: seat.bot === true,
    country: seat.bot ? null : countries.of(code, seat.id),
    host: seat.id === room.hostId,
    // Whoever left a game has no seat any more.
    here: !seat.bot && !room.away.includes(seat.id) && room.seats.some(({ id }) => id === seat.id),
  });
  if (!followed) {
    return { code, visibility, maxPlayers, openedAt, game: null, players: room.seats.map((seat) => ({ ...person(seat), playing: null })) };
  }
  const { state, round } = followed;
  const finished = state.status === "finished";
  return {
    code,
    visibility,
    maxPlayers,
    openedAt,
    game: { beganAt, round, finished, movedAt: store.latestOf(code).movedAt },
    players: state.players.map((player, i) => ({
      ...person(player),
      playing: {
        money: player.cash,
        worth: totalValue(state, player.id),
        out: player.removed ?? (player.bankrupt ? "bankrupt" : null),
        inJail: player.inJail,
        turn: !finished && i === state.currentPlayerIndex,
        won: finished && state.winnerId === player.id,
      },
    })),
  };
}
