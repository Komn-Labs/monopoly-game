/** Visitors, counted as the server does it, with the real SQL on Node's own SQLite. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sourceOf } from "../addresses.js";
import type { From } from "../hub.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { MAX_STATS_ROWS_A_DAY, Stats, WRITE_EVERY_MS } from "./stats.js";
import { MAX_IN_BATCH, MAX_VISITORS, MAX_VISITORS_AN_ADDRESS } from "./visits.js";

const DAY = "2026-12-28";
const NEXT = "2026-12-29";
const at = (time: string, on = DAY) => vi.setSystemTime(Date.parse(`${on}T${time}Z`));
const PHONE: From = { address: "203.0.113.7", agent: "Phone browser", origin: "https://spinit.komnlabs.com", device: "phone", page: "home" };

let database: NodeStatsDatabase;
let stats: Stats;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(`${DAY}T12:00:00Z`) });
  database = new NodeStatsDatabase();
  stats = new Stats(database);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const come = (from: From = PHONE, country = "LK") => stats.visit(sourceOf(from.address), country, from);
const today = () => database.sqlite.prepare("SELECT * FROM visits_today ORDER BY country, step").all().map((row) => ({ ...row }));
const steps = () => today().map(({ step }) => step);
/** What the days that are added up say, without the rows counted. */
const added = (day = DAY) => Object.fromEntries(Object.entries(database.counts(day)).filter(([what]) => !what.startsWith("rows/")));

describe("a visitor", () => {
  it("is one row a day, however often they come and from as many tabs", async () => {
    for (let i = 0; i < 3; i++) come();
    await stats.flush();
    come();
    await stats.flush();
    expect(today()).toEqual([{ day: DAY, visitor: expect.any(String), country: "LK", device: "phone", page: "home", via: "website", hour: "12", step: 0, link: "" }]);
  });

  it("is another for another address or another browser", async () => {
    come();
    come({ ...PHONE, address: "203.0.113.8" });
    come({ ...PHONE, agent: "Another browser" });
    await stats.flush();
    expect(today()).toHaveLength(3);
  });

  it("keeps the first page, device and hour of the day", async () => {
    come();
    at("15:00:00");
    come({ ...PHONE, page: "invite", device: "computer" });
    await stats.flush();
    expect(today()).toMatchObject([{ page: "home", device: "phone", hour: "12" }]);
  });

  it("is still the same after the server restarted", async () => {
    come().joined();
    await stats.flush();
    stats = new Stats(database);
    come();
    await stats.flush();
    expect(steps()).toEqual([1]);
    come().played();
    await stats.flush();
    expect(steps()).toEqual([2]);
  });

  it("has a mark that is another the next day, and holds nothing of the address or the browser", async () => {
    come();
    await stats.flush();
    const [first] = today();
    at("00:00:10", NEXT);
    come();
    await stats.flush();
    const both = today();
    expect(both).toHaveLength(2);
    expect(both.filter(({ visitor }) => visitor === first!.visitor)).toHaveLength(1);
    const everything = JSON.stringify(database.sqlite.prepare("SELECT * FROM visits_today JOIN salts USING (day)").all());
    expect(everything).not.toMatch(/203\.0|Phone browser/);
  });

  it("is counted as unknown where the page says nothing, or nonsense", async () => {
    come({ address: "203.0.113.9", device: "<b>", page: "'; DROP TABLE salts" }, "??");
    come({ address: "203.0.113.10", origin: "https://localhost", device: "tablet", page: "invite" }, "DE");
    come({ address: "203.0.113.11", origin: "capacitor://localhost", device: null }, "IN");
    await stats.flush();
    expect(today()).toMatchObject([
      { country: "??", device: "unknown", page: "unknown", via: "website" },
      { country: "DE", device: "tablet", page: "invite", via: "android" },
      { country: "IN", device: "unknown", page: "unknown", via: "iphone" },
    ]);
  });
});

describe("how far a visitor came", () => {
  it("goes up one step at a time, never down", async () => {
    const visit = come();
    const now = async () => (await stats.flush(), steps()[0]);
    expect(await now()).toBe(0);
    visit.joined();
    expect(await now()).toBe(1);
    visit.began();
    expect(await now()).toBe(2);
    visit.played();
    visit.joined();
    expect(await now()).toBe(2);
    visit.finished();
    expect(await now()).toBe(3);
    visit.joined();
    visit.played();
    expect(await now()).toBe(3);
    visit.began();
    expect(await now()).toBe(4);
    visit.finished();
    expect(await now()).toBe(4);
  });

  it("is right when it all happened before the first answer of the database", async () => {
    const visit = come();
    visit.joined();
    visit.began();
    visit.finished();
    await stats.flush();
    expect(steps()).toEqual([3]);
  });

  it("counts two games between two writes, and one game once when its write only seemed to fail", async () => {
    const [two, one] = [come(), come({ ...PHONE, address: "203.0.113.8" })];
    two.began();
    two.finished();
    two.began();
    one.began();
    one.finished();
    await stats.flush();
    expect(steps()).toEqual([3, 4]);

    const slow = come({ ...PHONE, address: "203.0.113.9" }, "ZA");
    slow.began();
    slow.finished();
    const { write } = database;
    vi.spyOn(database, "write").mockImplementationOnce(async (statements) => {
      await write.call(database, statements);
      throw new Error("no answer");
    });
    await stats.flush();
    await stats.flush();
    expect(steps()).toEqual([3, 4, 3]);
  });

  it("knows the second game also when the server restarted after the first", async () => {
    const first = come();
    first.began();
    first.finished();
    await stats.flush();
    stats = new Stats(database);
    const later = come();
    later.joined();
    later.began();
    await stats.flush();
    expect(steps()).toEqual([4]);
  });

  it("and doesn't take the same game for a second one", async () => {
    come().began();
    await stats.flush();
    stats = new Stats(database);
    const back = come();
    back.played();
    await stats.flush();
    back.finished();
    await stats.flush();
    expect(steps()).toEqual([3]);
  });

  it("writes nothing when nothing is new", async () => {
    come().joined();
    await stats.flush();
    const rows = database.counts(DAY)["rows/stats"];
    come().joined();
    await stats.flush();
    expect(database.counts(DAY)["rows/stats"]).toBe(rows);
  });
});

describe("a day that is over", () => {
  it("is added up, each thing on its own, and nothing of its visitors is left", async () => {
    come().began();
    come({ ...PHONE, address: "203.0.113.8", device: "computer", page: "invite" }, "DE");
    at("13:30:00");
    come({ ...PHONE, address: "203.0.113.9" }, "DE");
    await stats.flush();
    at("03:00:00", NEXT);
    come();
    await stats.flush();
    expect(added()).toEqual({
      "country/DE": 2, "country/LK": 1,
      "hour/12": 2, "hour/13": 1,
      "page/home": 2, "page/invite": 1,
      "via/website": 3,
      "way/computer/0": 1, "way/phone/0": 1, "way/phone/2": 1,
    });
    expect(today().map(({ day }) => day)).toEqual([NEXT]);
    expect(database.sqlite.prepare("SELECT day FROM salts").all().map(({ day }) => day)).toEqual([NEXT]);
  });

  it("waits three hours, so that a game over midnight can still end", async () => {
    at("23:50:00");
    const visit = come();
    visit.began();
    await stats.flush();
    at("02:59:59", NEXT);
    visit.finished();
    await stats.flush();
    expect(today()).toMatchObject([{ day: DAY, step: 3 }]);
    at("03:00:01", NEXT);
    visit.began(); // too late: that day is closed
    come();
    await stats.flush();
    expect(added()["way/phone/3"]).toBe(1);
    expect(today().map(({ day }) => day)).toEqual([NEXT]);
  });

  it("is added up once, also after restarts and when the admin page only looks", async () => {
    come();
    await stats.flush();
    at("12:00:00", NEXT);
    for (let i = 0; i < 3; i++) {
      stats = new Stats(database);
      stats.check();
      await stats.flush();
    }
    expect(added()["country/LK"]).toBe(1);
    expect(today()).toEqual([]);
    // The same server, still awake a day later.
    come();
    await stats.flush();
    at("12:00:00", "2026-12-30");
    stats.check();
    await vi.advanceTimersByTimeAsync(0);
    expect(added(NEXT)["country/LK"]).toBe(1);
    expect(today()).toEqual([]);
  });
});

describe("limits", () => {
  it("counts only so many from one address, and so many in all", async () => {
    for (let i = 0; i < MAX_VISITORS_AN_ADDRESS + 20; i++) come({ ...PHONE, agent: `Browser ${i}` });
    come({ ...PHONE, address: "203.0.113.8" });
    await stats.flush();
    expect(today()).toHaveLength(MAX_VISITORS_AN_ADDRESS + 1);
    for (let i = 0; i < MAX_VISITORS + 100; i++) come({ ...PHONE, address: `10.0.${i >> 8}.${i & 255}` });
    for (let i = 0; i < 2 + MAX_VISITORS / MAX_IN_BATCH; i++) await stats.flush();
    expect(today()).toHaveLength(MAX_VISITORS);
    expect(database.counts(DAY)["rows/stats"]).toBeLessThan(MAX_STATS_ROWS_A_DAY);
  });

  it("keeps a visitor whose row was lost for the next try, and doesn't ask a broken database for each", async () => {
    await stats.flush();
    const write = vi.spyOn(database, "write").mockRejectedValue(new Error("down"));
    come().joined();
    await stats.flush();
    write.mockRestore();
    await vi.advanceTimersByTimeAsync(WRITE_EVERY_MS);
    expect(steps()).toEqual([1]);

    stats = new Stats(database);
    const read = vi.spyOn(database, "read").mockRejectedValue(new Error("down"));
    for (let i = 0; i < 20; i++) {
      come();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(read).toHaveBeenCalledTimes(1);
    expect(stats.check()).toBe("failing");
  });
});
