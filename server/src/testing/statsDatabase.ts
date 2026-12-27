/** The stats database for the tests: the SQLite in Node, which runs the same SQL as Cloudflare's D1. */
import { DatabaseSync } from "node:sqlite";
import type { StatsDatabase, Statement, Value } from "../stats/stats.js";

export class NodeStatsDatabase implements StatsDatabase {
  readonly sqlite = new DatabaseSync(":memory:");
  /** How often it was asked, writing or reading. */
  asked = 0;
  /** Rows a write says it wrote besides those it did: Cloudflare counts a row in an index too. */
  extraRows = 0;

  async write(statements: readonly Statement[]): Promise<number> {
    this.asked++;
    this.sqlite.exec("BEGIN");
    try {
      let rows = 0;
      for (const [sql, ...values] of statements) rows += Number(this.sqlite.prepare(sql).run(...values).changes);
      this.sqlite.exec("COMMIT");
      return rows + this.extraRows;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  async read(sql: string, ...values: Value[]): Promise<Array<Record<string, Value>>> {
    this.asked++;
    return this.sqlite.prepare(sql).all(...values).map((row) => ({ ...row }) as Record<string, Value>);
  }

  /** The day's counts, as "rooms/public": 2. */
  counts(day: string): Record<string, number> {
    const rows = this.sqlite.prepare("SELECT what, which, count FROM day_counts WHERE day = ? ORDER BY what, which").all(day);
    return Object.fromEntries(rows.map(({ what, which, count }) => [`${String(what)}/${String(which)}`, Number(count)]));
  }
}

/** A database that never answers. */
export const SILENT_DATABASE: StatsDatabase = { write: () => new Promise(() => {}), read: () => new Promise(() => {}) };
