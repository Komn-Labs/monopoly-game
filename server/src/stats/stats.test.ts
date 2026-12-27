/** The stats store, with the real SQL on Node's own SQLite. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleConnections } from "../connections.js";
import { Hub } from "../hub.js";
import { RoomStore } from "../rooms.js";
import { TestServer, connect } from "../testing/lines.js";
import { NodeStatsDatabase, SILENT_DATABASE } from "../testing/statsDatabase.js";
import { HURRY_MS, LONGEST_ANSWER_MS, MAX_STATS_ROWS_A_DAY, Stats, WRITE_AFTER_MS, WRITE_EVERY_MS } from "./stats.js";
import { TABLES } from "./tables.js";

const DAY = "2026-12-28";
const HOUR = 3_600_000;
let database: NodeStatsDatabase;
let warnings: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(`${DAY}T12:00:00Z`) });
  database = new NodeStatsDatabase();
  warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the stats store", () => {
  it("makes its tables at first use, counts by day and kind, and adds to what is there", async () => {
    const stats = new Stats(database);
    stats.count("rooms", "public");
    stats.count("rooms", "private");
    stats.count("rooms", "public");
    await stats.flush();
    expect(database.counts(DAY)).toMatchObject({ "rooms/public": 2, "rooms/private": 1 });
    stats.count("rooms", "public");
    await stats.flush();
    expect(database.counts(DAY)).toMatchObject({ "rooms/public": 3, "rooms/private": 1 });
    expect(warnings).not.toHaveBeenCalled();
  });

  it("makes each table once, also over restarts", async () => {
    for (let start = 0; start < 3; start++) {
      const stats = new Stats(database);
      stats.count("rooms", "public");
      await stats.flush();
      expect(stats.check()).toBe("working");
    }
    expect(database.counts(DAY)["rooms/public"]).toBe(3);
    expect(database.sqlite.prepare("SELECT version FROM versions").all()).toHaveLength(TABLES.length);
  });

  it("counts for the day it happened, also when it is written after midnight", async () => {
    const stats = new Stats(database);
    await stats.flush();
    vi.setSystemTime(Date.parse(`${DAY}T23:59:59Z`));
    stats.count("rooms", "public");
    vi.setSystemTime(Date.parse("2026-12-29T00:00:03Z"));
    stats.count("rooms", "public");
    await stats.flush();
    expect(database.counts(DAY)["rooms/public"]).toBe(1);
    expect(database.counts("2026-12-29")["rooms/public"]).toBe(1);
  });

  it("writes the first number soon, and then seldom, all in one question", async () => {
    const stats = new Stats(database);
    stats.count("rooms", "public");
    await vi.advanceTimersByTimeAsync(WRITE_AFTER_MS);
    expect(database.counts(DAY)["rooms/public"]).toBe(1);
    const before = database.asked;
    for (let second = 0; second < 100; second++) {
      stats.count("rooms", second % 2 ? "public" : "private");
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(database.asked).toBe(before);
    await vi.advanceTimersByTimeAsync(WRITE_EVERY_MS);
    expect(database.asked).toBe(before + 1);
    expect(database.counts(DAY)).toMatchObject({ "rooms/public": 51, "rooms/private": 50 });
    // Cloudflare lets one run of the server ask 1,000 times: more than a day of play without a pause.
    expect((24 * HOUR) / WRITE_EVERY_MS).toBeLessThan(1000);
  });

  it("asks nothing while there is nothing to write", async () => {
    const stats = new Stats(database);
    stats.hurry();
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(database.asked).toBe(0);
  });

  it("hurries when the last player left, but never more often than every 15 s", async () => {
    const stats = new Stats(database);
    const comeAndGo = () => (stats.count("rooms", "public"), stats.hurry());
    comeAndGo();
    await vi.advanceTimersByTimeAsync(0);
    expect(database.counts(DAY)["rooms/public"]).toBe(1);
    const before = database.asked;
    for (let second = 0; second < 60; second++) {
      comeAndGo();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(database.asked - before).toBeLessThanOrEqual(60_000 / HURRY_MS);
    await vi.advanceTimersByTimeAsync(HURRY_MS);
    expect(database.counts(DAY)["rooms/public"]).toBe(61);
  });
});

describe("the day's allowance of rows", () => {
  const counted = () => database.counts(DAY)["rows/stats"];

  it("counts the rows it writes in the database, with those only the database knows of", async () => {
    const stats = new Stats(database);
    stats.count("rooms", "public");
    await stats.flush();
    expect(counted()).toBe(2);
    database.extraRows = 3;
    stats.count("rooms", "public");
    await stats.flush();
    database.extraRows = 0;
    stats.count("rooms", "public");
    await stats.flush();
    expect(counted()).toBe(2 + 5 + 2);
  });

  it("stops at the limit, also after a restart, says so once, and is new the next day", async () => {
    await new Stats(database).flush();
    database.sqlite.prepare("INSERT INTO day_counts VALUES (?, 'rows', 'stats', ?)").run(DAY, MAX_STATS_ROWS_A_DAY - 3);
    const stats = new Stats(database);
    stats.count("rooms", "public");
    await stats.flush();
    expect(stats.check()).toBe("working");
    for (let i = 0; i < 3; i++) {
      stats.count("rooms", "public");
      await stats.flush();
    }
    expect(stats.check()).toBe("full");
    expect(database.counts(DAY)["rooms/public"]).toBe(1);
    expect(counted()).toBeLessThanOrEqual(MAX_STATS_ROWS_A_DAY);
    expect(warnings).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(24 * HOUR);
    stats.count("rooms", "public");
    await stats.flush();
    expect(stats.check()).toBe("working");
    expect(database.counts("2026-12-29")["rooms/public"]).toBe(1);
  });
});

describe("a database that doesn't work", () => {
  it("loses its numbers, says so once, and works again when it is back", async () => {
    const stats = new Stats(database);
    const write = vi.spyOn(database, "write").mockRejectedValue(new Error("down"));
    for (let i = 0; i < 5; i++) {
      stats.count("rooms", "public");
      await stats.flush();
    }
    expect(stats.check()).toBe("failing");
    expect(warnings).toHaveBeenCalledTimes(1);
    write.mockRestore();
    stats.count("rooms", "public");
    await stats.flush();
    expect(stats.check()).toBe("working");
    expect(database.counts(DAY)["rooms/public"]).toBe(1);
  });

  it("writes all of a batch or nothing", async () => {
    const stats = new Stats(database);
    await stats.flush();
    await expect(database.write([["INSERT INTO day_counts VALUES (?, 'a', 'b', 1)", DAY], ["INSERT INTO nowhere VALUES (1)"]])).rejects.toThrow();
    expect(database.counts(DAY)).toEqual({});
  });

  it("gives up on one that never answers, and holds no more than one question open", async () => {
    const write = vi.spyOn(SILENT_DATABASE, "write");
    const stats = new Stats(SILENT_DATABASE);
    stats.count("rooms", "public");
    const written = stats.flush();
    stats.count("rooms", "public");
    void stats.flush();
    expect(write).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LONGEST_ANSWER_MS);
    await written;
    expect(stats.check()).toBe("failing");
  });
});

describe("the state on the admin page", () => {
  it("tries a database that wasn't used yet, for the next time it is asked", async () => {
    const stats = new Stats(database);
    expect(stats.check()).toBe("unknown");
    await stats.flush();
    expect(stats.check()).toBe("working");
    const { asked } = database;
    for (let i = 0; i < 10; i++) stats.check();
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(database.asked).toBe(asked);
  });
});

describe("what the server counts", () => {
  it("each room that is opened, by kind, written when the last player leaves; and nothing about who", async () => {
    vi.useRealTimers();
    const hub = new Hub();
    const today = new Date().toISOString().slice(0, 10);
    handleConnections(hub, new RoomStore(), { stats: new Stats(database) });
    const server = new TestServer(hub);
    const ana = connect(server.address);
    try {
      const request = (visibility: "public" | "private") => ana.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility });
      await new Promise<void>((done) => ana.once("connect", done));
      expect((await request("private")).ok).toBe(true);
      expect((await request("private")).ok).toBe(false); // she has a room: nothing is opened, nothing counted
      ana.disconnect();
      await vi.waitFor(() => expect(database.counts(today)).toEqual({ "rooms/private": 1, "rows/stats": 2 }));
    } finally {
      ana.disconnect();
      server.stop();
    }
  });
});
