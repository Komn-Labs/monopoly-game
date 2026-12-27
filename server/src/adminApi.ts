/**
 * What the admin page (client/src/admin/) gets from the server, in types only:
 * the page is built from this file too. Not in shared/: that holds the game,
 * and a change there asks every open page to reload.
 */
import type { PlayerId, RemovalReason, RoomVisibility } from "@game/shared";

/** Every answer's address begins with this; the Worker asks for the key there (admin.ts). */
export type AdminPath = "/admin/api/live" | HistoryPath;
/** Answered by the Worker from the stats database, for `?days=` and as many days before (stats/history.ts). */
export type HistoryPath = "/admin/api/visits";

/** `GET /admin/api/live`: every open room, as it is now. */
export interface LiveAnswer {
  /** The server's clock (ms): the times below are compared with it, not with the browser's. */
  now: number;
  /** Pages connected: players, watchers, and people on the home page. */
  connections: number;
  maxRooms: number;
  stats: StatsState;
  /** Games being played first, then finished ones, then rooms that wait; oldest first in each. */
  rooms: LiveRoom[];
}

/**
 * How the stats database is: `none`: this server has none; `unknown`: not used
 * since the server started; `failing`: numbers are being lost; `full`: the
 * day's allowance is used up.
 */
export type StatsState = "none" | "unknown" | "working" | "failing" | "full";

/** How many of each kind. */
export type Counts = Record<string, number>;

/** `GET /admin/api/visits?days=30`. A visitor is counted once a day, so a sum over days is of daily visits, not of people. */
export interface VisitsAnswer {
  /** The server's day (UTC). */
  today: string;
  /** The first day visitors were counted; null: none yet. */
  since: string | null;
  /** Of both periods, oldest first; a day with no visitor is left out. */
  days: Array<{ day: string; visits: number }>;
  now: VisitSums;
  before: VisitSums;
}

export interface VisitSums {
  /** By two letters, or `??`. */
  country: Counts;
  /** The first page of the day: `home`, `invite` or `unknown`. */
  page: Counts;
  /** `website`, `android` or `iphone`. */
  via: Counts;
  /** The hour of the day's first visit (UTC): `00` to `23`. */
  hour: Counts;
  /** Device and how far they came: `phone/2`; the steps are `STEPS` (stats/visits.ts). */
  way: Counts;
}

export interface LiveRoom {
  code: string;
  visibility: RoomVisibility;
  maxPlayers: number;
  /** When it was opened (ms); null if nobody knows any more. */
  openedAt: number | null;
  /** Null while the room waits. */
  game: LiveGame | null;
  /** In turn order. */
  players: LivePlayer[];
}

export interface LiveGame {
  beganAt: number | null;
  /** How often the turn has gone round the table, from 1. */
  round: number;
  finished: boolean;
}

export interface LivePlayer {
  id: PlayerId;
  name: string;
  color: string;
  bot: boolean;
  /** Where they last connected from: two letters, or `??`; null for a bot. */
  country: string | null;
  host: boolean;
  /** A person whose page is connected now. */
  here: boolean;
  /** Only in a game. */
  playing: null | {
    money: number;
    /** `totalValue`, as on the results page. */
    worth: number;
    /** Out of the game: the reason, or null. */
    out: "bankrupt" | RemovalReason | null;
    inJail: boolean;
    /** The game waits for this player's turn. */
    turn: boolean;
    won: boolean;
  };
}
