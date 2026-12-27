/**
 * What the admin page (client/src/admin/) gets from the server: types, and the
 * few numbers both must agree on. The page is built from this file too. Not in shared/: that holds the game,
 * and a change there asks every open page to reload.
 */
import type { GameEvent, GameState, PlayerId, RemovalReason, RoomVisibility } from "@game/shared";

/** Every answer's address begins with this; the Worker asks for the key there (admin.ts). */
export type AdminPath = "/admin/api/live" | HistoryPath;
/** Answered by the Worker from the stats database, for `?days=` and as many days before (stats/history.ts). */
export type HistoryPath = "/admin/api/visits" | "/admin/api/games" | "/admin/api/board" | "/admin/api/countries" | "/admin/api/links" | "/admin/api/returning" | "/admin/api/server";

/** `GET /admin/api/live`: every open room, as it is now. */
export interface LiveAnswer {
  /** The server's clock (ms): the times below are compared with it, not with the browser's. */
  now: number;
  /** Pages connected: players, watchers, and people on the home page. */
  connections: number;
  maxRooms: number;
  stats: StatsState;
  /** Rows written today (UTC) and the most in a day: to save the rooms, and for these numbers. */
  saved: Used;
  counted: Used;
  /** Games being played first, then finished ones, then rooms that wait; oldest first in each. */
  rooms: LiveRoom[];
}

/** `GET /admin/api/live/ABCD`: one room and its game, as they are now (admin.ts). */
export interface OneRoomAnswer {
  now: number;
  /** Null: there is no such room (any more). */
  room: LiveRoom | null;
  /** Null: its game hasn't started. */
  game: SeenGame | null;
  /** The last things that happened in the game, oldest first; `at`: when, by the server's clock, or null: before the server last started. */
  happened: Array<{ event: GameEvent; round: number; at: number | null }>;
}
/** A game without what only the rules need. */
export type SeenGame = Omit<GameState, "rng" | "decks" | "history">;

/** The numbers a game's record has of each tile, in this order (stats/retell.ts). */
export const TILE_NUMBERS = ["landed", "offered", "bought", "auctioned", "sold", "bids", "rent", "visits", "built", "mortgaged", "knockedOut", "spent"] as const;
export type TileNumber = (typeof TILE_NUMBERS)[number];

/** `GET /admin/api/board?days=366`: sums over the latest 1,000 games of those days that were counted, narrowed as Games is. */
export interface BoardAnswer {
  /** The day of the first game that was counted; null: none yet. */
  since: string | null;
  games: number;
  turns: number;
  rounds: number;
  offers: number;
  trades: number;
  /** The round of the first full colour set, and of the first player out, in the middle one of the games that had it; null: none had. */
  firstSet: number | null;
  firstOut: number | null;
  /** For each tile its `TILE_NUMBERS`. */
  tiles: number[][];
  /** How often each total of the two dice came, from 2 to 12. */
  dice: number[];
  /** By round, from the first: the average money in hand, and how many games came so far. */
  money: Array<{ money: number; games: number }>;
}

/** How much of a limit is used up. */
export interface Used {
  now: number;
  most: number;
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
  /** The first page of the day: `home`, `invite` or `unknown`; `post` for all who came by one of the owner's links. */
  page: Counts;
  /** `website`, `android` or `iphone`. */
  via: Counts;
  /** The hour of the day's first visit (UTC): `00` to `23`. */
  hour: Counts;
  /** Device and how far they came: `phone/2`; the steps are `STEPS` (stats/visits.ts). */
  way: Counts;
}

/** Where the owner posts links, and how a link's code begins there. */
export const POST_PLACES = {
  facebook: { name: "Facebook", code: "fb" },
  reddit: { name: "Reddit", code: "rd" },
  whatsapp: { name: "WhatsApp", code: "wa" },
  tiktok: { name: "TikTok", code: "tt" },
  other: { name: "Somewhere else", code: "at" },
} as const;
export type PostPlace = keyof typeof POST_PLACES;
export const MAX_LINKS = 500;
/** The longest name of a group. */
export const MAX_LINK_NAME = 40;

/** A link for one post: `/?ref=` and its code. `POST /admin/api/links` with `{ place, name }` makes one and answers with it; `DELETE` with `?code=` removes it. */
export interface PostLink {
  code: string;
  place: PostPlace;
  /** The group or page. */
  name: string;
  /** Which post in that group, from 1. */
  post: number;
  madeAt: number;
}

/** `GET /admin/api/links?days=30`: every link, the newest first, with the visitors who came by it: how many came how far (`STEPS`, stats/visits.ts) and no further. */
export interface LinksAnswer {
  today: string;
  links: Array<PostLink & { steps: number[] }>;
}

/**
 * `GET /admin/api/returning?days=30`: only the players who said that we may
 * count them (stats/players.ts). `days` and `active` are of the period; the
 * others of everyone who is kept, 13 months at most.
 */
export interface ReturningAnswer {
  today: string;
  /** The day the first one was counted; null: none yet. */
  since: string | null;
  /** Of both periods, oldest first: players who are new, and who were here before. A day with none is left out. */
  days: Array<{ day: string; fresh: number; back: number }>;
  /** How many different ones played in the period. */
  active: number;
  /** Visitors who played in the period since the counting began, whatever they said: each once a day, as in `days`. */
  played: number;
  all: Again;
  /** By the week of their first game, from Monday, the newest first; at most 12. */
  weeks: Array<Again & { week: string }>;
  /** By the post they came by on their first day (null: none), the most players first; posts whose link was removed are left out. */
  links: Array<Again & { link: Omit<PostLink, "madeAt"> | null }>;
}

/** Players, and how many of them played again exactly 1, 7 and 30 days after their first. `due`: for how many that day is over. */
export interface Again {
  players: number;
  day1: { due: number; back: number };
  day7: { due: number; back: number };
  day30: { due: number; back: number };
}

/** `GET /admin/api/countries?days=30`. A player is counted once for each game they play. */
export interface CountriesAnswer {
  now: { players: Counts; games: Counts };
  before: { players: Counts; games: Counts };
}

/**
 * `GET /admin/api/games?days=30`: games by the time they started. Narrowed with
 * `room=public|private`, `table=2|3|4|5` (5: five or more) and
 * `bots=with|without`; `offset`: the asker's time, in minutes before or after
 * UTC, for the hours. With `days=1` the day before is counted up to this time.
 */
export interface GamesAnswer {
  today: string;
  /** The day of the first game recorded; null: none yet. */
  since: string | null;
  /** Of both periods, oldest first; a day without a game is left out. */
  days: Array<{ day: string; games: number; won: number }>;
  now: GameSums;
  before: GameSums;
  /** Rooms, whatever the games are narrowed to. */
  rooms: { opened: Counts; unstarted: Counts; refused: Counts };
  /** The newest first. */
  latest: LatestGame[];
}

export interface GameSums {
  games: number;
  /** Not over yet, as far as anyone knows. */
  running: number;
  won: number;
  /** How they ended (`Ending`, stats/games.ts). */
  endings: Counts;
  /** People who played, a person once for each game. */
  people: number;
  withBots: number;
  /** The average of the games that are over, in seconds and rounds; null: none. */
  seconds: number | null;
  rounds: number | null;
  /** The average wait before the start, in seconds, and games by it: `WAITS`, in the same order. */
  waited: number | null;
  waits: number[];
  /** Games by the people in them: "1" to "6". */
  tables: Counts;
  /** Games started, by day of the week (0: Sunday) and hour in the asker's time: `0/21`. */
  hours: Counts;
  characters: Counts;
  /** Averages of the games with a winner; null: none. */
  average: { houses: number; auctions: number; jail: number; trades: number } | null;
  /** Games over, and in how many of them players used each. */
  over: number;
  talk: { written: number; voice: number; live: number };
  /** For each house rule: games with it on, and for the games with a winner with it on and off how many and their average length in seconds. */
  rules: Record<Rule, { games: number; on: Lengths; off: Lengths }>;
  /** Games with a winner, by length: `LENGTHS`, in the same order. */
  lengths: number[];
  /** Players the server took out: why, and in which round: `ROUNDS`, in the same order. */
  removals: Counts;
  removalRounds: number[];
  /** Wins against a fair share: in a game of four, each has a quarter of a win. In games with a winner that had both people and bots. */
  sides: { people: Share; bots: Share };
  /** The same by place in the turn order, the first player first, of all games with a winner. */
  seats: Share[];
  /** The colour set that brought the winner the most. */
  sets: Counts;
}

/** Where each group begins: waits before a start (s), lengths of a game (s), and rounds. The last one has no end. */
export const WAITS = [0, 120, 300, 600] as const;
export const LENGTHS = [0, 900, 1800, 2700, 3600] as const;
export const ROUNDS = [1, 4, 9, 16] as const;

export type Rule = "auctions" | "doubleRentOnFullSet" | "collectRentInJail" | "holidayPot";
export interface Lengths {
  games: number;
  seconds: number | null;
}
export interface Share {
  won: number;
  fair: number;
}

export interface LatestGame {
  startedAt: number;
  seconds: number | null;
  people: number;
  bots: number;
  public: boolean;
  rounds: number | null;
  ending: string | null;
  botWon: boolean;
}

/**
 * What goes wrong by itself. `stopped`: the server's own move failed, so the
 * game can't go on; `failed`: what a player asked for hit an error; `crashed`:
 * a page showed "Something went wrong"; `unsaved`: a restart would lose
 * something of a room, or lost it; `numbers`: these statistics have a gap
 * (once a day at most).
 */
export type ProblemKind = "stopped" | "failed" | "crashed" | "unsaved" | "numbers";

/** Where each group begins (ms): how long a player who lost the connection was away, and an answer took there and back. The last one has no end. */
export const BACK_AFTER = [0, 5_000, 15_000, 30_000] as const;
export const ANSWERED_IN = [0, 50, 100, 200, 400] as const;

/** `GET /admin/api/server?days=30`. Today's limits are in the live answer. */
export interface ServerAnswer {
  today: string;
  /** The first day counted; null: none yet. */
  since: string | null;
  /** Of both periods, oldest first: the most at once. A day when nobody came is left out. */
  days: Array<{ day: string; people: number; rooms: number }>;
  now: ServerSums;
  before: ServerSums;
  /** How often in the period, and the last day; what didn't happen is left out. */
  problems: Partial<Record<ProblemKind, { count: number; last: string }>>;
  /** The game versions with a game or a problem in the period, the newest first. */
  versions: VersionSums[];
}

export interface ServerSums {
  /** The most at once, and the most rows written in a day to save the rooms. */
  people: number;
  rooms: number;
  saved: number;
  /** Players who lost the connection in a game: how soon they were back (`BACK_AFTER`: "0" to "3"), or `gone`. */
  back: Counts;
  /** Answers by how long they took: `ANSWERED_IN`, "0" to "4". */
  answers: Counts;
  /** By reason. */
  reports: Counts;
  /** People in the games that are over, and how many of them were taken out for a lost connection. */
  played: number;
  disconnected: number;
}

export interface VersionSums {
  version: string;
  /** The day of its first game in the period; null: none. */
  first: string | null;
  games: number;
  /** Games over, and those with a winner. */
  over: number;
  won: number;
  /** As in `ServerSums`. */
  played: number;
  disconnected: number;
  problems: number;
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
  /** When its last move came, or it began (ms); null: before the server last started. */
  movedAt: number | null;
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
