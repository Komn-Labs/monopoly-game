/** What the Server page reads, from rows whose sums are known by hand. */
import { beforeEach, describe, expect, it } from "vitest";
import type { ServerAnswer } from "../adminApi.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { history } from "./history.js";
import type { Value } from "./stats.js";
import { TABLES } from "./tables.js";

const NOW = Date.parse("2026-12-28T18:00:00Z");
let database: NodeStatsDatabase;
let made = 0;

const count = (day: string, what: string, which: string, times: number) => void database.sqlite.prepare("INSERT INTO day_counts VALUES (?, ?, ?, ?)").run(day, what, which, times);
/** A game of two that had a winner, unless said otherwise. */
function game(day: string, version: string, more: Record<string, Value> = {}): void {
  const started_at = Date.parse(`${day}T10:00:00Z`) + ++made;
  const row = { id: `g${made}`, started_at, public: 1, players: 2, bots: 0, countries: "[]", characters: "[]", settings: "{}", version, ended_at: started_at + 60_000, ending: "winner", removals: "[]", ...more };
  const columns = Object.keys(row);
  database.sqlite.prepare(`INSERT INTO games (${columns.join()}) VALUES (${columns.map(() => "?").join()})`).run(...(Object.values(row) as Value[]));
}
const RUNNING = { ended_at: null, ending: null, removals: null };

beforeEach(async () => {
  database = new NodeStatsDatabase();
  await database.write(TABLES.flat().map((sql) => [sql] as const));
});

const ask = async (days = 7): Promise<ServerAnswer> => {
  const { status, body } = await history(database, "/admin/api/server", new URLSearchParams({ days: String(days) }), NOW);
  expect(status).toBe(200);
  return body as ServerAnswer;
};
const NONE = { people: 0, rooms: 0, saved: 0, back: {}, answers: {}, reports: {}, played: 0, disconnected: 0 };

describe("the server's days", () => {
  it("are nothing before the first", async () => {
    expect(await ask()).toEqual({ today: "2026-12-28", since: null, days: [], now: NONE, before: NONE, problems: {}, versions: [] } satisfies ServerAnswer);
  });

  it("give the most of a period, never a sum of days, and the sums of what was counted", async () => {
    count("2026-12-01", "most", "people", 99); // before both periods
    count("2026-12-20", "most", "people", 7);
    count("2026-12-20", "reports", "spam", 1);
    count("2026-12-22", "most", "rooms", 1);
    count("2026-12-22", "most", "people", 3);
    count("2026-12-28", "most", "people", 5);
    count("2026-12-28", "most", "rooms", 2);
    count("2026-12-22", "most", "saved", 900);
    count("2026-12-28", "most", "saved", 100);
    for (const day of ["2026-12-22", "2026-12-28"]) {
      count(day, "back", "0", 2);
      count(day, "back", "gone", 1);
      count(day, "answers", "4", 10);
      count(day, "reports", "hate", 1);
    }
    const { since, days, now, before } = await ask();
    expect(since).toBe("2026-12-01");
    expect(days).toEqual([{ day: "2026-12-20", people: 7, rooms: 0 }, { day: "2026-12-22", people: 3, rooms: 1 }, { day: "2026-12-28", people: 5, rooms: 2 }]);
    expect(now).toEqual({ ...NONE, people: 5, rooms: 2, saved: 900, back: { "0": 4, gone: 2 }, answers: { "4": 20 }, reports: { hate: 2 } });
    expect(before).toEqual({ ...NONE, people: 7, reports: { spam: 1 } });
  });

  it("count who was taken out for a lost connection, among the players of games that are over", async () => {
    game("2026-12-28", "v1", { players: 3, removals: '[["disconnected",2],["left",3],["disconnected",4]]' });
    game("2026-12-27", "v1", { players: 2 });
    game("2026-12-28", "v1", { players: 4, ...RUNNING });
    game("2026-12-18", "v1", { players: 6, removals: '[["disconnected",1]]' });
    const { now, before } = await ask();
    expect([now.played, now.disconnected, before.played, before.disconnected]).toEqual([5, 2, 6, 1]);
  });

  it("add up a problem over its versions, with the last day it happened, but not from before the period", async () => {
    count("2026-12-15", "problems", "crashed/v1", 50);
    count("2026-12-26", "problems", "crashed/v1", 2);
    count("2026-12-23", "problems", "crashed/v2", 1);
    count("2026-12-25", "problems", "crashed/v0", 1);
    count("2026-12-24", "problems", "numbers/v1", 1);
    expect((await ask()).problems).toEqual({ crashed: { count: 4, last: "2026-12-26" }, numbers: { count: 1, last: "2026-12-24" } });
  });

  it("show the versions side by side, the newest first, each with its own problems", async () => {
    game("2026-12-10", "v1"); // too long ago
    game("2026-12-23", "v1", { ending: "everyone-left", removals: '[["disconnected",1]]' });
    game("2026-12-24", "v1");
    game("2026-12-26", "v2");
    game("2026-12-27", "v2", RUNNING);
    count("2026-12-23", "problems", "crashed/v1", 2);
    count("2026-12-24", "problems", "failed/v1", 1);
    count("2026-12-28", "problems", "stopped/v3", 1);
    expect((await ask()).versions).toEqual([
      { version: "v2", first: "2026-12-26", games: 2, over: 1, won: 1, played: 2, disconnected: 0, problems: 0 },
      { version: "v1", first: "2026-12-23", games: 2, over: 2, won: 1, played: 4, disconnected: 1, problems: 3 },
      { version: "v3", first: null, games: 0, over: 0, won: 0, played: 0, disconnected: 0, problems: 1 },
    ]);
  });

  it("list the ten newest versions at most, also when an older one had a problem", async () => {
    for (let i = 1; i <= 12; i++) game("2026-12-25", `v${i}`);
    count("2026-12-25", "problems", "crashed/v1", 1);
    const { versions, problems } = await ask();
    expect(versions.map(({ version }) => version)).toEqual(["v12", "v11", "v10", "v9", "v8", "v7", "v6", "v5", "v4", "v3"]);
    expect(problems.crashed?.count).toBe(1);
  });
});
