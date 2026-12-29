/** What the admin page's Server shows of the past days (docs/ADMIN.md, section 7): how full it was, lost connections, answers, problems, and the game versions side by side. */
import type { ProblemKind, ServerAnswer, ServerSums, VersionSums } from "../adminApi.js";
import { startOf, sumsOf, type Period } from "./history.js";
import type { StatsDatabase } from "./stats.js";

/** The most versions listed. */
const VERSIONS = 10;

/** Of one game: the players taken out for a lost connection. */
const DISCONNECTED = "(SELECT count(*) FROM json_each(games.removals) AS one WHERE json_extract(one.value, '$[0]') = 'disconnected')";
/** Of the games that are over: only then it is known who was taken out. */
const PLAYERS = `sum(CASE WHEN ended_at IS NOT NULL THEN players ELSE 0 END) AS played, sum(${DISCONNECTED}) AS disconnected`;

const none = (): ServerSums => ({ people: 0, rooms: 0, saved: 0, back: {}, answers: {}, reports: {}, played: 0, disconnected: 0 });

export async function serverHistory(database: StatsDatabase, period: Period): Promise<ServerAnswer> {
  const { before, from, today } = period;
  const [{ sums }, most, players, versions, problems, [first]] = await Promise.all([
    sumsOf(database, ["back", "answers", "reports"], period),
    database.read("SELECT day, which, count FROM day_counts WHERE what = 'most' AND day BETWEEN ? AND ? ORDER BY day", before, today),
    database.read(`SELECT started_at >= ? AS recent, ${PLAYERS} FROM games WHERE started_at >= ? GROUP BY 1`, startOf(from), startOf(before)),
    database.read(
      `SELECT version, min(started_at) AS first, count(*) AS games, sum(ended_at IS NOT NULL) AS over, sum(ending = 'winner') AS won, ${PLAYERS}
        FROM games WHERE started_at >= ? GROUP BY version ORDER BY first DESC LIMIT ${VERSIONS}`,
      startOf(from),
    ),
    // `which` is the kind and the version: `crashed/0a1b2c`.
    database.read("SELECT which, sum(count) AS count, max(day) AS last FROM day_counts WHERE what = 'problems' AND day BETWEEN ? AND ? GROUP BY which", from, today),
    database.read("SELECT min(day) AS day FROM day_counts"),
  ]);

  const answer = { now: { ...none(), ...sums.now }, before: { ...none(), ...sums.before } };
  const days = new Map<string, { people: number; rooms: number }>();
  for (const { day, which, count } of most) {
    const kind = String(which) as "people" | "rooms" | "saved";
    const sum = answer[String(day) >= from ? "now" : "before"];
    sum[kind] = Math.max(sum[kind], Number(count));
    if (kind !== "saved") days.set(String(day), { people: 0, rooms: 0, ...days.get(String(day)), [kind]: Number(count) });
  }
  for (const { recent, played, disconnected } of players) Object.assign(answer[recent ? "now" : "before"], { played: Number(played), disconnected: Number(disconnected) });

  const listed: VersionSums[] = versions.map((row) => ({
    version: String(row.version),
    first: new Date(Number(row.first)).toISOString().slice(0, 10),
    games: Number(row.games),
    over: Number(row.over),
    won: Number(row.won ?? 0),
    played: Number(row.played),
    disconnected: Number(row.disconnected),
    problems: 0,
  }));
  const kinds: ServerAnswer["problems"] = {};
  for (const { which, count, last } of problems) {
    const [kind, version] = String(which).split("/") as [ProblemKind, string];
    const held = kinds[kind];
    kinds[kind] = { count: (held?.count ?? 0) + Number(count), last: held && held.last > String(last) ? held.last : String(last) };
    let sum = listed.find((one) => one.version === version);
    // It had problems, but no game.
    if (!sum && versions.length < VERSIONS) listed.push((sum = { version, first: null, games: 0, over: 0, won: 0, played: 0, disconnected: 0, problems: 0 }));
    if (sum) sum.problems += Number(count);
  }

  return {
    today,
    since: first?.day == null ? null : String(first.day),
    days: [...days].map(([day, counts]) => ({ day, ...counts })),
    ...answer,
    problems: kinds,
    versions: listed,
  };
}
