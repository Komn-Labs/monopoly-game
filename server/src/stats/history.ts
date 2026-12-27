/**
 * What the admin page reads of the days that are kept (docs/ADMIN.md, section
 * 8). The Worker asks this, never the game server: each request to the Worker
 * is a run of its own with its own allowance of questions, and a long sum never
 * keeps a game waiting. The answers are sums: no visitor's row leaves here.
 */
import type { Counts, HistoryPath, VisitsAnswer } from "../adminApi.js";
import type { StatsDatabase, Value } from "./stats.js";
import { VISIT_COUNTS } from "./visits.js";

export const LONGEST_PERIOD = 366;

const DAY_MS = 86_400_000;
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The days asked for, and as many before them to compare with. Days are UTC. */
export interface Period {
  days: number;
  /** The first day before, the first day asked for, and today. */
  before: string;
  from: string;
  today: string;
}

/** `days`: how many, today among them; null if that is no number of days. */
export function periodOf(days: string | null, now: number): Period | null {
  const count = /^\d{1,3}$/.test(days ?? "") ? Number(days) : 0;
  if (count < 1 || count > LONGEST_PERIOD) return null;
  return { days: count, before: dayOf(now - (2 * count - 1) * DAY_MS), from: dayOf(now - (count - 1) * DAY_MS), today: dayOf(now) };
}

/** Sums of things counted by the day, of the period and of the one before it: `sums.now.country.LK`. */
async function sumsOf<What extends string>(database: StatsDatabase, whats: readonly What[], { before, from, today }: Period) {
  const empty = () => Object.fromEntries(whats.map((what) => [what, {}])) as Record<What, Counts>;
  const sums = { now: empty(), before: empty() };
  const places = whats.map(() => "?").join(", ");
  const add = (rows: Array<Record<string, Value>>) => {
    for (const { recent, what, which, count } of rows) {
      const kinds: Counts = sums[recent ? "now" : "before"][what as What];
      kinds[String(which)] = (kinds[String(which)] ?? 0) + Number(count);
    }
  };
  add(
    await database.read(
      `SELECT day >= ? AS recent, what, which, sum(count) AS count FROM day_counts WHERE day BETWEEN ? AND ? AND what IN (${places}) GROUP BY 1, 2, 3`,
      from, before, today, ...whats,
    ),
  );
  return { sums, add };
}

export async function visitsHistory(database: StatsDatabase, period: Period): Promise<VisitsAnswer> {
  const { before, from, today } = period;
  const kinds = Object.keys(VISIT_COUNTS) as Array<keyof typeof VISIT_COUNTS>;
  const { sums, add } = await sumsOf(database, kinds, period);
  // The visitors of days that aren't added up yet: today's, and just after midnight yesterday's.
  const running = await Promise.all(
    kinds.map((kind) => database.read(`SELECT day >= ? AS recent, '${kind}' AS what, ${VISIT_COUNTS[kind]} AS which, count(*) AS count FROM visits_today WHERE day BETWEEN ? AND ? GROUP BY 1, 3`, from, before, today)),
  );
  running.forEach(add);
  // Each visitor has one country, so the countries add up to the visitors.
  const days = await database.read(
    `SELECT day, sum(count) AS visits FROM (
      SELECT day, count FROM day_counts WHERE what = 'country' AND day BETWEEN ? AND ?
      UNION ALL SELECT day, 1 FROM visits_today WHERE day BETWEEN ? AND ?) GROUP BY day ORDER BY day`,
    before, today, before, today,
  );
  const [first] = await database.read("SELECT min(day) AS day FROM (SELECT min(day) AS day FROM day_counts WHERE what = 'country' UNION ALL SELECT min(day) FROM visits_today)");
  return {
    today,
    since: first?.day == null ? null : String(first.day),
    days: days.map(({ day, visits }) => ({ day: String(day), visits: Number(visits) })),
    ...sums,
  };
}

const ANSWERS: Record<HistoryPath, (database: StatsDatabase, period: Period) => Promise<object>> = {
  "/admin/api/visits": visitsHistory,
};
export const HISTORY_PATHS = Object.keys(ANSWERS);

/** The answer to a request for `path` with `?days=`. */
export async function history(database: StatsDatabase | undefined, path: string, asked: URLSearchParams, now: number): Promise<{ status: number; body: object }> {
  const period = periodOf(asked.get("days"), now);
  if (!period) return { status: 400, body: { problem: `Say how many days: 1 to ${LONGEST_PERIOD}` } };
  if (!database) return { status: 503, body: { problem: "This server has no stats database" } };
  try {
    return { status: 200, body: await ANSWERS[path as HistoryPath](database, period) };
  } catch (error) {
    console.warn("The stats database didn't answer the admin page:", error);
    return { status: 503, body: { problem: "The stats database didn't answer" } };
  }
}
