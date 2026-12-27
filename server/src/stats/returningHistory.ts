/** The admin page's Coming back: of the players who said that we may count them (players.ts), how many are new and how many play again. */
import type { Again, PostPlace, ReturningAnswer } from "../adminApi.js";
import { sumsOf, type Period } from "./history.js";
import { AGAIN_AFTER } from "./players.js";
import type { StatsDatabase, Value } from "./stats.js";

/** Weeks in the table, this one among them. */
export const WEEKS = 12;

const DAY_MS = 86_400_000;
const daysBefore = (day: string, days: number): string => new Date(Date.parse(day) - days * DAY_MS).toISOString().slice(0, 10);
/** The Monday of that day's week. */
export const mondayOf = (day: string): string => daysBefore(day, (new Date(Date.parse(day)).getUTCDay() + 6) % 7);

/** Sums over the players of a group: of those for whom the day is over, how many played on it. */
const AGAIN = `count(*) AS players, ${AGAIN_AFTER.map((days) => `sum(first_day < ?) AS due${days}, sum(first_day < ? AND day${days}) AS back${days}`).join(", ")}`;
const cutsOf = (today: string): string[] => AGAIN_AFTER.flatMap((days) => [daysBefore(today, days), daysBefore(today, days)]);
const againOf = (row: Record<string, Value> | undefined): Again => {
  const due = (days: number) => ({ due: Number(row?.[`due${days}`] ?? 0), back: Number(row?.[`back${days}`] ?? 0) });
  return { players: Number(row?.players ?? 0), day1: due(1), day7: due(7), day30: due(30) };
};

export async function returningHistory(database: StatsDatabase, period: Period): Promise<ReturningAnswer> {
  const { before, from, today } = period;
  const cuts = cutsOf(today);
  const [[first], days, [active], [all], weeks, links] = await Promise.all([
    database.read("SELECT min(day) AS day FROM day_counts WHERE what = 'players'"),
    database.read(
      "SELECT day, sum(CASE WHEN which = 'new' THEN count ELSE 0 END) AS fresh, sum(CASE WHEN which = 'back' THEN count ELSE 0 END) AS back FROM day_counts WHERE what = 'players' AND day BETWEEN ? AND ? GROUP BY day ORDER BY day",
      before, today,
    ),
    database.read("SELECT count(*) AS players FROM players WHERE last_day >= ?", from),
    database.read(`SELECT ${AGAIN} FROM players`, ...cuts),
    database.read(`SELECT date(first_day, 'weekday 0', '-6 days') AS week, ${AGAIN} FROM players WHERE first_day >= ? GROUP BY 1 ORDER BY 1 DESC`, ...cuts, daysBefore(mondayOf(today), 7 * (WEEKS - 1))),
    database.read(
      `SELECT links.code, place, name, post, ${AGAIN} FROM players LEFT JOIN links ON links.code = players.link WHERE players.link = '' OR links.removed = 0 GROUP BY players.link ORDER BY players DESC`,
      ...cuts,
    ),
  ]);
  const since = first?.day == null ? null : String(first.day);
  return {
    today,
    since,
    days: days.map((row) => ({ day: String(row.day), fresh: Number(row.fresh), back: Number(row.back) })),
    active: Number(active!.players),
    played: since === null ? 0 : await playedIn(database, { ...period, from: since > from ? since : from }),
    all: againOf(all),
    weeks: weeks.map((row) => ({ week: String(row.week), ...againOf(row) })),
    links: links.map((row) => ({
      link: row.code == null ? null : { code: String(row.code), place: row.place as PostPlace, name: String(row.name), post: Number(row.post) },
      ...againOf(row),
    })),
  };
}

/** The visitors who played on those days, whatever they said when we asked: once a day each, as the players are. */
async function playedIn(database: StatsDatabase, period: Period): Promise<number> {
  const { sums } = await sumsOf(database, ["way"], period);
  const [running] = await database.read("SELECT count(*) AS count FROM visits_today WHERE day BETWEEN ? AND ? AND step >= 2", period.from, period.today);
  return Object.entries(sums.now.way).reduce((all, [way, count]) => all + (Number(way.split("/")[1]) >= 2 ? count : 0), Number(running!.count));
}
