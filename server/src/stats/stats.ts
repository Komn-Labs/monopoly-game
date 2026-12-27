/**
 * Keeps numbers about how the game is used, for the admin page (docs/ADMIN.md):
 * how many visitors came and rooms were opened on a day, never who they were.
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
import { randomBytes } from "node:crypto";
import { DEV_VERSION, type ReportReason, type RoomVisibility } from "@game/shared";
import type { ProblemKind, StatsState, Used } from "../adminApi.js";
import type { From } from "../hub.js";
import { giveUpLost } from "./games.js";
import { Players, forgetOldPlayers } from "./players.js";
import { TABLES } from "./tables.js";
import type { WhyUnstarted } from "./unstarted.js";
import { ADDED_UP_AFTER_MS, Visit, Visitors, addUpBefore } from "./visits.js";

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
  rooms: RoomVisibility;
  /** Rooms closed without a game. */
  unstarted: WhyUnstarted;
  /** Players who couldn't join a room, each time they tried. */
  refused: Refused;
  /** Reports about a player that arrived. */
  reports: ReportReason;
  /** Players who lost the connection in a game: the group of how long they were away (`BACK_AFTER`), or never back. */
  back: string;
  /** Pages that answered the server's ping: the group of how long that took (`ANSWERED_IN`). */
  answers: string;
}
export type Refused = "game-started" | "full" | "not-found" | "too-many-guesses";

/** What is kept as the most there were on a day; in the table as `most`. `saved`: rows written to save the rooms. */
export type Most = "people" | "rooms" | "saved";

/** Which group a value is in, as it is counted: "0", "1", … */
export const groupIn = (from: readonly number[], value: number): string => String(Math.max(0, from.filter((start) => value >= start).length - 1));

/** Rows written in a day (UTC) before counting stops: with the 80,000 of the saved games (saving.ts) still under Cloudflare's 100,000. */
export const MAX_STATS_ROWS_A_DAY = 10_000;
/** The first number is written this soon, and then no more often than this. */
export const WRITE_AFTER_MS = 5_000;
export const WRITE_EVERY_MS = 2 * 60_000;
/** What changes all the time is written this seldom: every time costs rows of the day's allowance. */
export const SELDOM_MS = 10 * 60_000;
const SELDOM: ReadonlySet<string> = new Set<keyof Counted>(["answers"]);
/** With nobody connected the server may stop after a minute or two: then this often. */
export const HURRY_MS = 15_000;
/** Players who changed their mind and are deleted this soon, in a day. More wait for the next write: a program can ask for any number, and each is a question to the database. */
export const MAX_HURRIED_A_DAY = 100;
/** Kept statements in one batch, and the most that wait: more are lost. */
const KEPT_AT_ONCE = 50;
const MOST_KEPT = 500;
/** A database that hasn't answered by then doesn't. */
export const LONGEST_ANSWER_MS = 10_000;

const day = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The first day (UTC) that isn't added up yet: today, and just after midnight yesterday too. */
const lastOpenDay = (): string => day(Date.now() - ADDED_UP_AFTER_MS);

const ADD = "INSERT INTO day_counts VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = count + excluded.count";
/** The rows the stats wrote themselves are counted in the same table, so that a restart doesn't forget them. */
const OWN_ROWS = ["rows", "stats"] as const;
const AT_LEAST = "INSERT INTO day_counts VALUES (?, 'most', ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count WHERE excluded.count > count";
/** `kind/version`. Once a day is enough to know that there is a gap; written twice, it is still one. */
const GAP = "INSERT INTO day_counts VALUES (?, 'problems', ?, 1) ON CONFLICT DO NOTHING";
const KEEP_SALT = "INSERT INTO salts VALUES (?, ?) ON CONFLICT DO NOTHING";

export class Stats {
  /** Counted and not written yet, by day, what and kind. */
  private waiting = new Map<string, [day: string, what: string, which: string, count: number]>();
  /** The most at once, by kind, and whether that is written. */
  private readonly most = new Map<Most, { day: string; count: number; written: boolean }>();
  /** Statements that wait as they are. Writing one twice must do no harm: after a failure it is tried again. */
  private kept: Statement[] = [];
  /** The records of the games whose rooms are open now (games.ts). */
  openGames: () => string[] = () => [];
  /** Rows written today to save the rooms (saving.ts). */
  savedRows: () => number = () => 0;
  private readonly visitors = new Visitors(() => this.schedule());
  private readonly players = new Players();
  /** Today's, which makes a visitor's mark (visits.ts). */
  private salt = "";
  /** Every day before this one is added up. */
  private addedUp = "";
  private preparing: Promise<void> | undefined;
  /** After a failure visitors are lost until then, instead of asking for each. */
  private askAgainAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> | undefined;
  private lastWrite = -Infinity;
  private seldomAt = -Infinity;
  private hurrying = false;
  /** Writes hurried today for players who changed their mind. */
  private hurried = { day: "", count: 0 };
  private ready = false;
  private today = "";
  /** Rows written today, and those of the last batch that its own count didn't foresee. */
  private rows = 0;
  private unforeseen = 0;
  private state: StatsState = "unknown";

  constructor(
    private readonly database: StatsDatabase,
    /** The game version that runs: a problem is counted for it. */
    private readonly version: string = DEV_VERSION,
  ) {}

  /** Something happened, today. */
  count<What extends keyof Counted>(what: What, which: Counted[What]): void {
    this.add(what, which);
  }

  /** Something went wrong by itself. Nothing says for whom. */
  problem(kind: Exclude<ProblemKind, "numbers">): void {
    this.add("problems", `${kind}/${this.version}`);
  }

  private add(what: string, which: string): void {
    const today = day(Date.now());
    const key = `${today}/${what}/${which}`;
    const held = this.waiting.get(key);
    if (held) held[3]++;
    else this.waiting.set(key, [today, what, which, 1]);
    this.schedule();
  }

  /** There are this many now. */
  highest(which: Most, count: number): void {
    if (this.isMost(which, count)) this.schedule();
  }

  private isMost(which: Most, count: number): boolean {
    const today = day(Date.now());
    const held = this.most.get(which);
    if (count === 0 || (held?.day === today && held.count >= count)) return false;
    this.most.set(which, { day: today, count, written: false });
    return true;
  }

  /** Runs this with the next write. It must be one that can run twice. */
  keep(statement: Statement): void {
    if (this.kept.length < MOST_KEPT) this.kept.push(statement);
    this.schedule();
  }

  /** Rows of these numbers written today, as far as is known. */
  get used(): Used {
    return { now: this.today === day(Date.now()) ? this.rows : 0, most: MAX_STATS_ROWS_A_DAY };
  }

  /** Someone opened a page. `source`: where from, scrambled (addresses.ts). Their address goes no further than this moment, or the first answer of the database. */
  visit(source: string, country: string, from: From): Visit {
    const visit = new Visit(this.visitors.mark);
    const now = Date.now();
    const known = () => visit.is(this.visitors.visitor(now, this.today, this.salt, source, country, from));
    if (this.today === day(now)) known();
    else if (now < this.askAgainAt) visit.is(undefined);
    else
      this.prepare().then(known, (error: unknown) => {
        this.failed(error);
        visit.is(undefined);
      });
    return visit;
  }

  /** A player who said that we may count them is in a game (players.ts). */
  player(source: string, number: unknown, visit?: Visit): void {
    this.players.counted(day(Date.now()), source, number, visit);
    this.schedule();
  }

  /** They changed their mind. Done once the database has nothing of them. */
  forgetPlayer(number: unknown): Promise<void> {
    const done = this.players.forget(number);
    const today = day(Date.now());
    if (this.hurried.day !== today) this.hurried = { day: today, count: 0 };
    if (this.players.waiting && this.hurried.count < MAX_HURRIED_A_DAY) {
      this.hurried.count++;
      this.hurry();
    } else this.schedule();
    return done;
  }

  /** How the database is; if it wasn't used since the start, or a day has to be added up, it is asked now, for the next time. */
  check(): StatsState {
    if (this.state === "unknown" || (this.addedUp !== lastOpenDay() && Date.now() >= this.lastWrite + WRITE_EVERY_MS)) void this.flush();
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
    if (this.timer !== undefined || this.writing || this.nothingWaits()) return;
    const [after, every] = this.hurrying ? [0, HURRY_MS] : [WRITE_AFTER_MS, WRITE_EVERY_MS];
    const wait = Math.max(after, this.lastWrite + every - Date.now());
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  private nothingWaits(): boolean {
    return this.waiting.size === 0 && this.kept.length === 0 && !this.visitors.waiting && !this.players.waiting && [...this.most.values()].every(({ written }) => written);
  }

  private async write(): Promise<void> {
    const now = Date.now();
    const seldom = this.hurrying || now >= this.seldomAt + SELDOM_MS;
    if (seldom) {
      this.seldomAt = now;
      this.isMost("saved", this.savedRows());
    }
    const all = [...this.waiting];
    const later = all.filter(([, [, what]]) => !seldom && SELDOM.has(what));
    this.waiting = new Map(later);
    const counts = all.filter((one) => !later.includes(one)).map(([, count]) => count);
    this.hurrying = false;
    this.lastWrite = now;
    let failed = () => {};
    try {
      await this.prepare();
      const openDay = lastOpenDay();
      if (this.addedUp !== openDay) {
        const rows = await soon(this.database.write([...addUpBefore(openDay), forgetOldPlayers(this.today), giveUpLost(Date.now(), this.openGames())]));
        this.rows += rows;
        this.unforeseen += rows;
        this.addedUp = openDay;
      }
      const visits = this.visitors.take(openDay);
      const players = this.players.take();
      const forgetting = this.players.forgetting();
      const most = [...this.most].filter(([, { written }]) => !written);
      const isWritten = (written: boolean) => most.forEach(([, held]) => (held.written = written));
      isWritten(true);
      const kept = this.kept.splice(0, KEPT_AT_ONCE);
      failed = () => {
        visits.failed();
        players.failed();
        isWritten(false);
        this.kept.unshift(...kept);
      };
      const statements: Statement[] = [
        ...counts.map((values): Statement => [ADD, ...values]),
        ...most.map(([which, { day: on, count }]): Statement => [AT_LEAST, on, which, count]),
        ...kept,
        ...visits.statements,
        ...players.statements,
        ...forgetting.statements,
      ];
      if (statements.length === 0) return this.is("working");
      // As many as the statements, and the row that says how many.
      const foreseen = statements.length + 1;
      if (this.rows + foreseen > MAX_STATS_ROWS_A_DAY) {
        failed();
        failed = () => {};
        // Whoever changed their mind is deleted on such a day too.
        if (forgetting.statements.length > 0) this.rows += await soon(this.database.write(forgetting.statements));
        forgetting.written();
        return this.is("full");
      }
      const written = await soon(this.database.write([...statements, [ADD, this.today, ...OWN_ROWS, foreseen + this.unforeseen]]));
      this.rows += written;
      this.unforeseen = written - foreseen;
      forgetting.written();
      this.is("working");
    } catch (error) {
      // Counts are not tried again: a batch that was only slow may be there, and would count twice. The others are: written twice, a visitor is still one.
      failed();
      this.failed(error);
    }
  }

  /** The tables, once, and each day its salt and how much was written. */
  private prepare(): Promise<void> {
    const today = day(Date.now());
    if (today === this.today) return Promise.resolve();
    this.preparing ??= soon(this.begin(today)).finally(() => (this.preparing = undefined));
    return this.preparing;
  }

  private async begin(today: string): Promise<void> {
    if (!this.ready) {
      await this.database.write([["CREATE TABLE IF NOT EXISTS versions (version INTEGER PRIMARY KEY)"]]);
      const [latest] = await this.database.read("SELECT coalesce(max(version), 0) AS version FROM versions");
      for (let version = Number(latest!.version); version < TABLES.length; version++) {
        await this.database.write([...TABLES[version]!.map((sql): Statement => [sql]), ["INSERT INTO versions VALUES (?)", version + 1]]);
      }
      this.ready = true;
    }
    const added = await this.database.write([[KEEP_SALT, today, randomBytes(32).toString("base64url")]]);
    // The one that is there: a server that ran before this one may have made it.
    const [kept] = await this.database.read("SELECT salt, (SELECT count FROM day_counts WHERE day = ? AND what = ? AND which = ?) AS rows FROM salts WHERE day = ?", today, ...OWN_ROWS, today);
    this.salt = String(kept!.salt);
    this.rows = Number(kept!.rows ?? 0) + added;
    this.unforeseen = added;
    this.today = today;
  }

  private failed(error: unknown): void {
    this.askAgainAt = Date.now() + WRITE_EVERY_MS;
    this.is("failing", error);
  }

  /** The log hears of a change only, not of every number that is lost. */
  private is(state: StatsState, error?: unknown): void {
    if (state === this.state) return;
    this.state = state;
    if (state === "failing" || state === "full") this.keep([GAP, day(Date.now()), `numbers/${this.version}`]);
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
