/**
 * Players who come back, for the admin page (docs/ADMIN.md, section 6): only
 * those who agreed to it. Their browser keeps a random number and says it when they
 * are in a game; the database keeps its hash with the days they played first
 * and last, and whether they played 1, 7 and 30 days after the first. It is
 * joined to no visit, game, name or country. Whoever changes their mind is
 * deleted, and everyone after 13 months.
 */
import { createHash } from "node:crypto";
import { countedFor } from "../addresses.js";
import type { Statement } from "./stats.js";
import type { Visit } from "./visits.js";

/** The days after the first on which it is looked at whether they play again. */
export const AGAIN_AFTER = [1, 7, 30] as const;
/** 13 months, as the page keeps its number (client/src/game/counted.ts). */
export const KEPT_DAYS = 395;

/** The most a day that are counted, and of them from one internet address: a program can make up numbers. */
export const MAX_PLAYERS = 2_000;
export const MAX_PLAYERS_AN_ADDRESS = 100;
/** Players written in one batch, and the most who wait to be forgotten. */
export const MAX_PLAYERS_IN_BATCH = 200;
const MOST_TO_FORGET = 1_000;

/** As the page makes them: 128 random bits. */
const NUMBER = /^[0-9a-f]{32}$/;
const idOf = (number: unknown): string | null => (typeof number === "string" && NUMBER.test(number) ? createHash("sha256").update(number).digest("base64url") : null);

/** New or back, once a day. Together with `WRITE` in one batch and before it, so that writing both twice counts once. */
const COUNT = `INSERT INTO day_counts
  SELECT ?, 'players', CASE WHEN EXISTS (SELECT 1 FROM players WHERE id = ?) THEN 'back' ELSE 'new' END, 1
  WHERE NOT EXISTS (SELECT 1 FROM players WHERE id = ? AND last_day >= ?)
  ON CONFLICT DO UPDATE SET count = count + 1`;
/** The post is the one their visit of that day is counted for (visits.ts), written before this in the same batch. Of the visit nothing else is kept. */
const WRITE = `INSERT INTO players (id, first_day, last_day, link) VALUES (?, ?, ?, coalesce((SELECT link FROM visits_today WHERE day = ? AND visitor = ?), ''))
  ON CONFLICT DO UPDATE SET last_day = excluded.last_day,
    ${AGAIN_AFTER.map((days) => `day${days} = day${days} OR julianday(excluded.last_day) - julianday(first_day) = ${days}`).join(", ")}
  WHERE excluded.last_day > last_day`;

/** Whoever was new more than 13 months before `today`. */
export const forgetOldPlayers = (today: string): Statement => ["DELETE FROM players WHERE first_day < date(?, ?)", today, `-${KEPT_DAYS} days`];

export class Players {
  private day = "";
  /** Whoever is counted today already. */
  private readonly known = new Set<string>();
  private readonly from = new Map<string, number>();
  private readonly toWrite = new Map<string, { day: string; visit: Visit | undefined }>();
  /** Who is to be deleted, and who waits to hear that it is done. */
  private readonly toForget = new Map<string, Array<() => void>>();

  get waiting(): boolean {
    return this.toWrite.size + this.toForget.size > 0;
  }

  /** This player is in a game. `source`: where from, scrambled; `visit`: their visit today, to know the post they came by. */
  counted(day: string, source: string, number: unknown, visit: Visit | undefined): void {
    const id = idOf(number);
    if (day !== this.day) {
      this.day = day;
      this.known.clear();
      this.from.clear();
    }
    if (!id || this.known.has(id) || this.toForget.has(id) || this.known.size >= MAX_PLAYERS) return;
    const counted = countedFor(source);
    if (counted.some(({ name, times }) => (this.from.get(name) ?? 0) >= MAX_PLAYERS_AN_ADDRESS * times)) return;
    for (const { name } of counted) this.from.set(name, (this.from.get(name) ?? 0) + 1);
    this.known.add(id);
    this.toWrite.set(id, { day, visit });
  }

  /** Done once the database has nothing of this number; never, if it can't be asked. */
  forget(number: unknown): Promise<void> {
    const id = idOf(number);
    if (!id) return Promise.resolve();
    this.toWrite.delete(id);
    const asked = this.toForget.get(id);
    if (!asked && this.toForget.size >= MOST_TO_FORGET) return new Promise(() => {});
    return new Promise((done) => void this.toForget.set(id, [...(asked ?? []), done]));
  }

  /** Who is to be deleted, after the players `take` gives. `written` tells those who wait. */
  forgetting(): { statements: Statement[]; written: () => void } {
    const gone = [...this.toForget].slice(0, MAX_PLAYERS_IN_BATCH);
    return {
      statements: gone.map(([id]): Statement => ["DELETE FROM players WHERE id = ?", id]),
      written: () => {
        for (const [id] of gone) {
          for (const done of this.toForget.get(id) ?? []) done();
          this.toForget.delete(id);
        }
      },
    };
  }

  /** The players to be written. `failed` puts them back: writing them twice does no harm. */
  take(): { statements: Statement[]; failed: () => void } {
    const players = [...this.toWrite].slice(0, MAX_PLAYERS_IN_BATCH);
    for (const [id] of players) this.toWrite.delete(id);
    return {
      statements: players.flatMap(([id, { day, visit }]): Statement[] => [[COUNT, day, id, id, day], [WRITE, id, day, day, visit?.row?.day ?? "", visit?.row?.mark ?? ""]]),
      failed: () => {
        for (const [id, player] of players) if (!this.toForget.has(id)) this.toWrite.set(id, player);
      },
    };
  }
}
