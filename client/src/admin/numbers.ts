/**
 * What the admin page works out from the server's sums (docs/ADMIN.md,
 * section 7). Pure. Days are the server's, in UTC; a day before the counting
 * began is null, never 0.
 */
import type { Counts, VisitSums } from "../../../server/src/adminApi.js";

export const PERIODS = [
  { days: 1, name: "Today" },
  { days: 7, name: "7 days" },
  { days: 30, name: "30 days" },
  { days: 90, name: "90 days" },
  { days: 365, name: "Year" },
] as const;

const DAY_MS = 86_400_000;
const atDay = (day: string): number => Date.parse(`${day}T00:00:00Z`);
export const dayBefore = (day: string, days: number): string => new Date(atDay(day) - days * DAY_MS).toISOString().slice(0, 10);

const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** "27 Dec" */
export const dayName = (day: string): string => SHORT.format(atDay(day));

export const total = (counts: Counts): number => Object.values(counts).reduce((sum, count) => sum + count, 0);
export const words = (count: number): string => Math.round(count).toLocaleString("en-US");
export const percent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);
export const many = (count: number, one: string, more = `${one}s`): string => `${words(count)} ${count === 1 ? one : more}`;

/** "5 min", "1 h 5 min" */
export function lengthWords(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under 1 min";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** One place on the line of time: a day, some days, or an hour. */
export interface Span {
  name: string;
  /** Under the chart. */
  short: string;
  /** It isn't over: its numbers still grow. */
  running?: boolean;
  /** Null: not counted. */
  values: Array<number | null>;
  /** The same place in the period before. */
  before: number | null;
}

/** Days shown together, so that a year stays readable. */
const togetherOf = (days: number): number => (days > 200 ? 30 : days > 45 ? 7 : 1);

/**
 * The period day by day, or in weeks or months when it is long. `read` gives a
 * day's values. The last group ends today; days left over at the beginning
 * are a group of their own, or join the first one when they are few.
 * `join` makes one number of the days of a group: their sum, or `Math.max`.
 */
export function spansOf<Day extends { day: string }>(days: Day[], period: number, today: string, since: string | null, series: ReadonlyArray<(day: Day) => number>, join = (a: number, b: number): number => a + b): Span[] {
  const byDay = new Map(days.map((one) => [one.day, one]));
  const sum = (from: number, to: number, read: (day: Day) => number): number | null => {
    let counted = 0;
    let known = false;
    for (let ago = from; ago > to; ago--) {
      const day = dayBefore(today, ago - 1);
      if (since === null || day < since) continue;
      known = true;
      const one = byDay.get(day);
      if (one) counted = join(counted, read(one));
    }
    return known ? counted : null;
  };
  const together = togetherOf(period);
  const spans: Span[] = [];
  const left = period % together;
  const oldest = period - (left === 0 || left < together / 2 ? left + together : left);
  for (let to = oldest; to >= 0; to -= together) {
    const from = to === oldest ? period : to + together;
    const [first, last] = [dayBefore(today, from - 1), dayBefore(today, to)];
    const before = series.map((read) => sum(from + period, to + period, read));
    spans.push({
      name: `${first === last ? dayName(first) : `${dayName(first)} to ${dayName(last)}`}${to === 0 ? ", so far" : ""}`,
      short: dayName(first),
      ...(to === 0 && { running: true }),
      values: series.map((read) => sum(from, to, read)),
      before: before.every((one) => one === null) ? null : before.reduce<number>((a, b) => a + (b ?? 0), 0),
    });
  }
  return spans;
}

/** Today hour by hour, beside yesterday. `hour`: the one that runs now (UTC); later ones aren't there yet. */
export const hoursOf = (today: Counts, yesterday: Counts | null, hour: number): Span[] =>
  Array.from({ length: 24 }, (_, h) => {
    const name = String(h).padStart(2, "0");
    return { name: `${name}:00 to ${name}:59 UTC${h === hour ? ", so far" : ""}`, short: `${name}:00`, ...(h === hour && { running: true }), values: [h > hour ? null : (today[name] ?? 0)], before: yesterday && (yesterday[name] ?? 0) };
  });

/** Whether the whole period before was counted, so that comparing with it is fair. */
export const comparable = (since: string | null, today: string, period: number): boolean => since !== null && since <= dayBefore(today, 2 * period - 1);

/** Visits up to the last full hour, to compare today with yesterday. */
export const untilHour = (hours: Counts, hour: number): number => total(Object.fromEntries(Object.entries(hours).filter(([name]) => Number(name) < hour)));

/** A change, as the page says it: "+12%"; null when there is nothing to compare with. */
export function changeOf(now: number, before: number): { words: string; up: boolean } | null {
  if (before === 0) return null;
  const change = Math.round(((now - before) / before) * 100);
  return { words: signed(change, "%"), up: change >= 0 };
}
export const signed = (change: number, unit: string): string => `${change < 0 ? "−" : "+"}${Math.abs(change).toLocaleString("en-US")}${unit}`;

/** The steps of a visitor's day (server/src/stats/visits.ts), in words. */
export const STEP_NAMES = ["Opened the page", "Went into a room", "Played a game", "Played one to the end", "Played another that day"] as const;

/** How many came at least as far as each step, from how far each came; `device`: only on that one. */
export function stepsOf(way: VisitSums["way"], device?: string): number[] {
  const reached = STEP_NAMES.map(() => 0);
  for (const [name, count] of Object.entries(way)) {
    const [on, step] = name.split("/");
    if (device !== undefined && on !== device) continue;
    for (let i = 0; i <= Number(step) && i < reached.length; i++) reached[i]! += count;
  }
  return reached;
}

/** Visitors by what they use. */
export function devicesOf(way: VisitSums["way"]): Counts {
  const devices: Counts = {};
  for (const [name, count] of Object.entries(way)) {
    const device = name.split("/")[0]!;
    devices[device] = (devices[device] ?? 0) + count;
  }
  return devices;
}

/** Every country anyone visited or played from, the most visits first. */
export const countriesOf = (visits: Counts, players: Counts): string[] =>
  [...new Set([...Object.keys(visits), ...Object.keys(players)])].sort((a, b) => (visits[b] ?? 0) - (visits[a] ?? 0) || (players[b] ?? 0) - (players[a] ?? 0) || a.localeCompare(b));
