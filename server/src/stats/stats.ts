/**
 * Keeps numbers about how the game is used, for the admin page (docs/ADMIN.md):
 * how many rooms were opened on a day, never by whom.
 *
 * The games come first. Nothing waits for the database: what is counted is held
 * in memory and written now and then, together. If the database is slow, full
 * or down, those numbers are lost, the log says so once, and the games go on.
 *
 * Two limits of Cloudflare's free plan shape this (docs/ADMIN.md, section 12):
 * rows written in a day, and 1,000 questions to the database in one run of a
 * program. A batch is one question, and the game server may run for days: so
 * it writes seldom, and the admin page's history is read by the Worker.
 *
 * Plain code: the database is Cloudflare's D1 when live (worker.ts), Node's own
 * SQLite in the tests (testing/statsDatabase.ts).
 */
import type { StatsState } from "../adminApi.js";
import { TABLES } from "./tables.js";

export type Value = string | number | null;
export type Statement = readonly [sql: string, ...values: Value[]];

export interface StatsDatabase {
  /** Runs them in order, all or none, and says how many rows that wrote. */
  write(statements: readonly Statement[]): Promise<number>;
  read(sql: string, ...values: Value[]): Promise<Array<Record<string, Value>>>;
}

/** What is counted, and its kinds. */
export interface Counted {
  /** Rooms opened. */
  rooms: "public" | "private";
}

/** Rows written in a day (UTC) before counting stops: with the 80,000 of the saved games (saving.ts) still under Cloudflare's 100,000. */
export const MAX_STATS_ROWS_A_DAY = 10_000;
/** The first number is written this soon, and then no more often than this. */
export const WRITE_AFTER_MS = 5_000;
export const WRITE_EVERY_MS = 2 * 60_000;
/** With nobody connected the server may stop after a minute or two: then this often. */
export const HURRY_MS = 15_000;
/** A database that hasn't answered by then doesn't. */
export const LONGEST_ANSWER_MS = 10_000;

const day = (now: number): string => new Date(now).toISOString().slice(0, 10);

const ADD = "INSERT INTO day_counts VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = count + excluded.count";
/** The rows the stats wrote themselves are counted in the same table, so that a restart doesn't forget them. */
const OWN_ROWS = ["rows", "stats"] as const;

export class Stats {
  /** Counted and not written yet, by day, what and kind. */
  private waiting = new Map<string, [day: string, what: string, which: string, count: number]>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> | undefined;
  private lastWrite = -Infinity;
  private hurrying = false;
  private ready = false;
  private today = "";
  /** Rows written today, and those of the last batch that its own count didn't foresee. */
  private rows = 0;
  private unforeseen = 0;
  private state: StatsState = "unknown";

  constructor(private readonly database: StatsDatabase) {}

  /** Something happened, today. */
  count<What extends keyof Counted>(what: What, which: Counted[What]): void {
    const today = day(Date.now());
    const key = `${today}/${what}/${which}`;
    const held = this.waiting.get(key);
    if (held) held[3]++;
    else this.waiting.set(key, [today, what, which, 1]);
    this.schedule();
  }

  /** How the database is; if it wasn't used since the start, it is tried now, for the next time this is asked. */
  check(): StatsState {
    if (this.state === "unknown") void this.flush();
    return this.state;
  }

  /** The last player left: what waits is written soon. */
  hurry(): void {
    this.hurrying = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.schedule();
  }

  /** Writes what waits now. Never fails. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.writing ??= this.write().finally(() => {
      this.writing = undefined;
      this.schedule();
    });
    return this.writing;
  }

  private schedule(): void {
    if (this.timer !== undefined || this.writing || this.waiting.size === 0) return;
    const [after, every] = this.hurrying ? [0, HURRY_MS] : [WRITE_AFTER_MS, WRITE_EVERY_MS];
    const wait = Math.max(after, this.lastWrite + every - Date.now());
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  private async write(): Promise<void> {
    const counts = [...this.waiting.values()];
    this.waiting = new Map();
    this.hurrying = false;
    this.lastWrite = Date.now();
    try {
      await soon(this.prepare());
      if (counts.length === 0) return this.is("working");
      // As many as the counts, and the row that says how many.
      const foreseen = counts.length + 1;
      if (this.rows + foreseen > MAX_STATS_ROWS_A_DAY) return this.is("full");
      const own = [this.today, ...OWN_ROWS, foreseen + this.unforeseen] as const;
      const written = await soon(this.database.write([...counts, own].map((values) => [ADD, ...values])));
      this.rows += written;
      this.unforeseen = written - foreseen;
      this.is("working");
    } catch (error) {
      // Not tried again: a batch that was only slow may be there, and would count twice.
      this.is("failing", error);
    }
  }

  /** The tables, once, and how much was written today. */
  private async prepare(): Promise<void> {
    if (!this.ready) {
      await this.database.write([["CREATE TABLE IF NOT EXISTS versions (version INTEGER PRIMARY KEY)"]]);
      const [latest] = await this.database.read("SELECT coalesce(max(version), 0) AS version FROM versions");
      for (let version = Number(latest!.version); version < TABLES.length; version++) {
        await this.database.write([...TABLES[version]!.map((sql): Statement => [sql]), ["INSERT INTO versions VALUES (?)", version + 1]]);
      }
      this.ready = true;
    }
    const today = day(Date.now());
    if (today === this.today) return;
    const [own] = await this.database.read("SELECT count FROM day_counts WHERE day = ? AND what = ? AND which = ?", today, ...OWN_ROWS);
    this.rows = Number(own?.count ?? 0);
    this.unforeseen = 0;
    this.today = today;
  }

  /** The log hears of a change only, not of every number that is lost. */
  private is(state: StatsState, error?: unknown): void {
    if (state === this.state) return;
    this.state = state;
    if (state === "failing") console.warn("The stats database doesn't work: numbers are lost, games are not touched:", error);
    if (state === "full") console.warn(`${this.rows} rows of stats written today: nothing is counted until tomorrow (UTC)`);
  }
}

/** The answer, or a failure when it takes too long. */
async function soon<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`no answer in ${LONGEST_ANSWER_MS / 1000} s`)), LONGEST_ANSWER_MS);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}
