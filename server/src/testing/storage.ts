/** Storage for the tests: texts in memory, as Cloudflare's keeps them, so nothing in it is shared with a running store. */
import type { Storage } from "../saving.js";

export class MemoryStorage implements Storage {
  readonly texts = new Map<string, string>();
  /** Rows written or deleted. */
  rows = 0;
  /** Every write and delete fails, as when Cloudflare's daily limit is reached. */
  broken = false;

  put(key: string, value: string): number {
    if (this.broken) throw new Error("Storage is broken");
    this.texts.set(key, value);
    this.rows++;
    return 1;
  }

  delete(key: string): number {
    if (this.broken) throw new Error("Storage is broken");
    this.rows++;
    return this.texts.delete(key) ? 1 : 0;
  }

  all(): Array<[string, string]> {
    return [...this.texts].sort(([a], [b]) => (a < b ? -1 : 1));
  }
}
