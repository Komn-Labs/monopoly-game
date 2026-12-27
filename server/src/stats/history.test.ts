/** What the admin page reads, from days written as the server writes them. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VisitsAnswer } from "../adminApi.js";
import { sourceOf } from "../addresses.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { history, periodOf } from "./history.js";
import { Stats } from "./stats.js";

const at = (time: string) => vi.setSystemTime(Date.parse(time));
let database: NodeStatsDatabase;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-20T12:00:00Z") });
  database = new NodeStatsDatabase();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ask = (days: string | null, path = "/admin/api/visits") => history(database, path, new URLSearchParams(days === null ? {} : { days }), Date.now());

describe("the period", () => {
  it("ends today, and has as many days before it", () => {
    const now = Date.parse("2026-03-02T00:00:01Z");
    expect(periodOf("1", now)).toEqual({ days: 1, before: "2026-03-01", from: "2026-03-02", today: "2026-03-02" });
    expect(periodOf("7", now)).toEqual({ days: 7, before: "2026-02-17", from: "2026-02-24", today: "2026-03-02" });
    expect(periodOf("365", now)).toMatchObject({ before: "2024-03-03", from: "2025-03-03" });
  });

  it("is refused when it is no number of days", async () => {
    for (const days of [null, "", "0", "-1", "1.5", "367", "9999", "x", "7 OR 1=1"]) expect((await ask(days)).status, String(days)).toBe(400);
  });
});

describe("visits", () => {
  async function days() {
    const stats = new Stats(database);
    let n = 0;
    const come = async (time: string, countries: string[], device = "phone", page = "home") => {
      at(time);
      for (const country of countries) {
        const address = `203.0.113.${++n}`;
        stats.visit(sourceOf(address), country, { address, device, page }).joined();
      }
      await stats.flush();
    };
    await come("2026-12-20T10:00:00Z", ["IN"]);
    await come("2026-12-24T10:00:00Z", ["LK", "LK", "DE"]);
    await come("2026-12-26T09:00:00Z", ["LK"], "tablet", "invite");
    await come("2026-12-28T01:00:00Z", ["LK", "FR"]);
    // The 26th is added up by now; the 27th had nobody; the 28th is running.
    expect(database.sqlite.prepare("SELECT DISTINCT day FROM visits_today").all()).toEqual([{ day: "2026-12-28" }]);
  }

  it("are summed over the days asked for and over as many before, today's too", async () => {
    await days();
    const { status, body } = await ask("3");
    expect(status).toBe(200);
    expect(body).toEqual({
      today: "2026-12-28",
      since: "2026-12-20",
      days: [{ day: "2026-12-24", visits: 3 }, { day: "2026-12-26", visits: 1 }, { day: "2026-12-28", visits: 2 }],
      now: {
        country: { LK: 2, FR: 1 },
        page: { invite: 1, home: 2 },
        via: { website: 3 },
        hour: { "09": 1, "01": 2 },
        way: { "tablet/1": 1, "phone/1": 2 },
      },
      before: { country: { LK: 2, DE: 1 }, page: { home: 3 }, via: { website: 3 }, hour: { "10": 3 }, way: { "phone/1": 3 } },
    } satisfies VisitsAnswer);
  });

  it("count a day once while it is running and after it is added up", async () => {
    await days();
    const total = async () => ((await ask("30")).body as VisitsAnswer).days.reduce((sum, { visits }) => sum + visits, 0);
    expect(await total()).toBe(7);
    at("2026-12-29T12:00:00Z");
    await new Stats(database).flush();
    expect(await total()).toBe(7);
  });

  it("are none before anything was counted", async () => {
    await new Stats(database).flush();
    expect((await ask("7")).body).toMatchObject({ since: null, days: [], now: { country: {}, way: {} } });
  });

  it("say so when there is no database, or it doesn't answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await history(undefined, "/admin/api/visits", new URLSearchParams({ days: "7" }), Date.now())).status).toBe(503);
    expect((await ask("7")).status).toBe(503); // no tables yet
  });
});
