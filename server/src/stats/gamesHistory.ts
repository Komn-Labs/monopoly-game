/** The sums of the games on record that the admin page shows (docs/ADMIN.md, section 7: Games and Fair play). The database adds them up, not the Worker. */
import type { Counts, GameSums, GamesAnswer, Rule } from "../adminApi.js";
import { startOf, sumsOf, type Period } from "./history.js";
import type { StatsDatabase, Value } from "./stats.js";

/** Where each group begins: waits before a start (s), lengths of a game (s), and rounds. The last one has no end. */
export const WAITS = [0, 120, 300, 600] as const;
export const LENGTHS = [0, 900, 1800, 2700, 3600] as const;
export const ROUNDS = [1, 4, 9, 16] as const;
const RULES: readonly Rule[] = ["auctions", "doubleRentOnFullSet", "collectRentInJail", "holidayPot"];
const LATEST = 10;

const SECONDS = "(ended_at - started_at) / 1000.0";
const WON = "ending = 'winner'";
const TABLE = "(players + bots)";

/** Which group a value is in: 0, 1, … */
const groupOf = (value: string, from: readonly number[]): string => `(${from.slice(1).map((start) => `(${value} >= ${start})`).join(" + ")})`;
const rule = (name: Rule): string => `json_extract(settings, '$.${name}')`;

/** What the asker narrowed the games to; anything else narrows nothing. */
function narrowed(asked: URLSearchParams): string {
  const table = asked.get("table") ?? "";
  return [
    { public: "public = 1", private: "public = 0" }[asked.get("room") ?? ""],
    /^[2-4]$/.test(table) ? `${TABLE} = ${table}` : table === "5" ? `${TABLE} >= 5` : undefined,
    { with: "bots > 0", without: "bots = 0" }[asked.get("bots") ?? ""],
  ]
    .filter((one) => one !== undefined)
    .map((one) => ` AND ${one}`)
    .join("");
}

/** Minutes from UTC to the asker's time. */
const offsetOf = (given: string | null): number => (/^-?\d{1,3}$/.test(given ?? "") && Math.abs(Number(given)) <= 840 ? Number(given) : 0);

type Row = Record<string, Value>;
const numberOr = (value: Value | undefined): number | null => (value === null || value === undefined ? null : Number(value));

const none = (): GameSums => ({
  games: 0, running: 0, won: 0, endings: {}, people: 0, withBots: 0, seconds: null, rounds: null, waited: null, waits: WAITS.map(() => 0),
  tables: {}, hours: {}, characters: {}, average: null, over: 0, talk: { written: 0, voice: 0, live: 0 },
  rules: Object.fromEntries(RULES.map((name) => [name, { games: 0, on: { games: 0, seconds: null }, off: { games: 0, seconds: null } }])) as GameSums["rules"],
  lengths: LENGTHS.map(() => 0), removals: {}, removalRounds: ROUNDS.map(() => 0),
  sides: { people: { won: 0, fair: 0 }, bots: { won: 0, fair: 0 } }, seats: [], sets: {},
});

export async function gamesHistory(database: StatsDatabase, period: Period, asked: URLSearchParams, now: number): Promise<GamesAnswer> {
  const from = startOf(period.from);
  // Today is compared with yesterday up to the same time.
  const beforeEnds = period.days === 1 ? now - 86_400_000 : from;
  const where = `started_at >= ? AND (started_at >= ? OR started_at < ?)${narrowed(asked)}`;
  const span = [startOf(period.before), from, beforeEnds] as const;
  /** Asked once for both periods; `recent` tells them apart. */
  const read = (columns: string, { also = "", and = "", by = "" } = {}) =>
    database.read(`SELECT started_at >= ? AS recent, ${columns} FROM games${also} WHERE ${where}${and} GROUP BY 1${by}`, from, ...span);

  const lengthOf = (name: Rule, on: 0 | 1) => {
    const which = `${WON} AND ${rule(name)} = ${on}`;
    return [`sum(${which}) AS ${name}${on}`, `avg(CASE WHEN ${which} THEN ${SECONDS} END) AS ${name}Seconds${on}`];
  };
  const [totals, endings, waits, tables, hours, characters, lengths, removals, removalRounds, seats, sets, days, latest, [first], { sums }] = await Promise.all([
    read(
      [
        "count(*) AS games", "sum(ending IS NULL) AS running", `sum(${WON}) AS won`, "sum(players) AS people", "sum(bots > 0) AS withBots",
        // One brought back by a browser has no known start, so no length.
        `avg(CASE WHEN ended_at > started_at THEN ${SECONDS} END) AS seconds`, "avg(rounds) AS rounds", "avg(waited) AS waited",
        `avg(CASE WHEN ${WON} THEN houses END) AS houses`, `avg(CASE WHEN ${WON} THEN auctions END) AS auctions`,
        `avg(CASE WHEN ${WON} THEN jail END) AS jail`, `avg(CASE WHEN ${WON} THEN trades END) AS trades`,
        "sum(ended_at IS NOT NULL) AS over", "sum(written) AS written", "sum(voice) AS voice", "sum(live) AS live",
        ...RULES.flatMap((name) => [`sum(${rule(name)} = 1) AS ${name}Games`, ...lengthOf(name, 1), ...lengthOf(name, 0)]),
        ...(["people", "bots"] as const).flatMap((side) => {
          const mixed = `${WON} AND bots > 0`;
          return [`sum(${mixed} AND winner_bot = ${side === "bots" ? 1 : 0}) AS ${side}Won`, `sum(CASE WHEN ${mixed} THEN 1.0 * ${side === "bots" ? "bots" : "players"} / ${TABLE} END) AS ${side}Fair`];
        }),
      ].join(", "),
    ),
    read("ending AS which, count(*) AS count", { and: " AND ending IS NOT NULL", by: ", 2" }),
    read(`${groupOf("waited", WAITS)} AS which, count(*) AS count`, { and: " AND waited IS NOT NULL", by: ", 2" }),
    read("players AS which, count(*) AS count", { by: ", 2" }),
    read(`strftime('%w/%H', started_at / 1000 + ${offsetOf(asked.get("offset")) * 60}, 'unixepoch') AS which, count(*) AS count`, { by: ", 2" }),
    read("one.value AS which, count(*) AS count", { also: ", json_each(characters) AS one", by: ", 2" }),
    read(`${groupOf(SECONDS, LENGTHS)} AS which, count(*) AS count`, { and: ` AND ${WON} AND ended_at > started_at`, by: ", 2" }),
    read("json_extract(one.value, '$[0]') AS which, count(*) AS count", { also: ", json_each(removals) AS one", by: ", 2" }),
    read(`${groupOf("json_extract(one.value, '$[1]')", ROUNDS)} AS which, count(*) AS count`, { also: ", json_each(removals) AS one", by: ", 2" }),
    read(`seat.value AS seat, sum(winner_seat = seat.value) AS won, sum(1.0 / ${TABLE}) AS fair`, { also: ", json_each('[0,1,2,3,4,5]') AS seat", and: ` AND ${WON} AND ${TABLE} > seat.value`, by: ", 2 ORDER BY 1, 2" }),
    read("winner_set AS which, count(*) AS count", { and: " AND winner_set IS NOT NULL", by: ", 2" }),
    database.read(`SELECT date(started_at / 1000, 'unixepoch') AS day, count(*) AS games, sum(${WON}) AS won FROM games WHERE started_at >= ?${narrowed(asked)} GROUP BY 1 ORDER BY 1`, startOf(period.before)),
    database.read(`SELECT started_at, CASE WHEN ended_at > started_at THEN ${SECONDS} END AS seconds, players, bots, public, rounds, ending, winner_bot FROM games WHERE started_at >= ?${narrowed(asked)} ORDER BY started_at DESC LIMIT ${LATEST}`, from),
    database.read("SELECT date(min(started_at) / 1000, 'unixepoch') AS day FROM games"),
    sumsOf(database, ["rooms", "unstarted", "refused"], period),
  ]);

  const answer = { now: none(), before: none() };
  const each = (rows: Row[], take: (into: GameSums, row: Row) => void) => rows.forEach((row) => take(answer[row.recent ? "now" : "before"], row));
  const into = (what: "endings" | "tables" | "hours" | "characters" | "removals" | "sets") => (sum: GameSums, { which, count }: Row) => void ((sum[what] as Counts)[String(which)] = Number(count));
  const placed = (what: "waits" | "lengths" | "removalRounds") => (sum: GameSums, { which, count }: Row) => void (sum[what][Number(which)] = Number(count));

  each(totals, (sum, row) => {
    for (const what of ["games", "running", "won", "people", "withBots", "over"] as const) sum[what] = Number(row[what] ?? 0);
    for (const what of ["seconds", "rounds", "waited"] as const) sum[what] = numberOr(row[what]);
    for (const what of ["written", "voice", "live"] as const) sum.talk[what] = Number(row[what] ?? 0);
    if (row.houses != null) sum.average = { houses: Number(row.houses), auctions: Number(row.auctions), jail: Number(row.jail), trades: Number(row.trades) };
    for (const name of RULES) {
      const lengthsOf = (on: 0 | 1) => ({ games: Number(row[`${name}${on}`] ?? 0), seconds: numberOr(row[`${name}Seconds${on}`]) });
      sum.rules[name] = { games: Number(row[`${name}Games`] ?? 0), on: lengthsOf(1), off: lengthsOf(0) };
    }
    for (const side of ["people", "bots"] as const) sum.sides[side] = { won: Number(row[`${side}Won`] ?? 0), fair: Number(row[`${side}Fair`] ?? 0) };
  });
  each(endings, into("endings"));
  each(tables, into("tables"));
  each(hours, into("hours"));
  each(characters, into("characters"));
  each(removals, into("removals"));
  each(sets, into("sets"));
  each(waits, placed("waits"));
  each(lengths, placed("lengths"));
  each(removalRounds, placed("removalRounds"));
  each(seats, (sum, { won, fair }) => void sum.seats.push({ won: Number(won), fair: Number(fair) }));

  return {
    today: period.today,
    since: first?.day == null ? null : String(first.day),
    days: days.map(({ day, games, won }) => ({ day: String(day), games: Number(games), won: Number(won) })),
    ...answer,
    rooms: { opened: sums.now.rooms, unstarted: sums.now.unstarted, refused: sums.now.refused },
    latest: latest.map((row) => ({
      startedAt: Number(row.started_at),
      seconds: numberOr(row.seconds),
      people: Number(row.players),
      bots: Number(row.bots),
      public: row.public === 1,
      rounds: numberOr(row.rounds),
      ending: row.ending === null ? null : String(row.ending),
      botWon: row.winner_bot === 1,
    })),
  };
}
