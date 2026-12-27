/** The stats store, with the real SQL on Node's own SQLite. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "../../../client/src/connection.js";
import { handleConnections, type ConnectionOptions } from "../connections.js";
import { Hub } from "../hub.js";
import { RoomStore, type RoomStoreOptions } from "../rooms.js";
import { SavedRooms } from "../saving.js";
import { TestServer, connect } from "../testing/lines.js";
import { MemoryStorage } from "../testing/storage.js";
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

  it("keeps the most there were at once, also over a restart and a new day", async () => {
    const most = (day = DAY) => database.counts(day)["most/people"];
    let stats = new Stats(database);
    for (const people of [2, 5, 3]) stats.highest("people", people);
    await stats.flush();
    expect(most()).toBe(5);
    stats = new Stats(database);
    stats.highest("people", 4);
    await stats.flush();
    expect(most()).toBe(5);
    stats.highest("people", 6);
    await stats.flush();
    expect(most()).toBe(6);
    vi.setSystemTime(Date.parse("2026-12-29T12:00:00Z"));
    stats.highest("people", 1);
    await stats.flush();
    expect([most(), most("2026-12-29")]).toEqual([6, 1]);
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
    expect(counted()).toBe(1 + 2); // the day's salt, the count, and this row
    database.extraRows = 3;
    stats.count("rooms", "public");
    await stats.flush();
    database.extraRows = 0;
    stats.count("rooms", "public");
    await stats.flush();
    expect(counted()).toBe(3 + 5 + 2);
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
  const today = () => new Date().toISOString().slice(0, 10);
  let server: TestServer;
  let hub: Hub;
  let store: RoomStore;
  let stats: Stats;
  const opened: Connection[] = [];
  const serve = (options: ConnectionOptions = {}, storeOptions: RoomStoreOptions = {}) => {
    hub = new Hub();
    store = new RoomStore(storeOptions);
    stats = new Stats(database);
    handleConnections(hub, store, { stats, botFill: false, rateLimits: false, ...options });
    server = new TestServer(hub);
  };
  /** Someone at an address of their own. */
  const open = async (n: number) => {
    const connection = connect(server.address, "dev", {}, { address: `203.0.113.${n}`, country: "LK", device: "phone", page: "home" });
    opened.push(connection);
    await new Promise<void>((done) => connection.once("connect", done));
    return connection;
  };
  const create = async (connection: Connection, visibility: "public" | "private" = "private") => {
    const made = await connection.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility });
    if (!made.ok) throw new Error(made.error.message);
    return { code: made.room.code, seatId: made.seatId, token: made.token };
  };
  const join = (connection: Connection, code: string, name: string) => connection.emitWithAck("room:join", { code, name });
  /** Everybody leaves, and the server writes what it counted. */
  const written = async (expected: Record<string, number>) => {
    for (const connection of opened.splice(0)) connection.disconnect();
    await vi.waitFor(() => expect(database.counts(today())).toMatchObject(expected), { timeout: 3000 });
    return database.counts(today());
  };
  const stepsOf = () => database.sqlite.prepare("SELECT step FROM visits_today ORDER BY step").all().map(({ step }) => step);

  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    for (const connection of opened.splice(0)) connection.disconnect();
    server.stop();
  });

  it("each room that is opened, by kind, written when the last player leaves; and nothing about who", async () => {
    serve();
    const ana = await open(1);
    const { code } = await create(ana);
    expect((await ana.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" })).ok).toBe(false); // she has a room: nothing is opened, nothing counted
    const counts = await written({ "rooms/private": 1 });
    expect(Object.keys(counts).sort()).toEqual(["most/people", "most/rooms", "rooms/private", "rows/stats"]);
    const everything = JSON.stringify(["day_counts", "visits_today"].map((table) => database.sqlite.prepare(`SELECT * FROM ${table}`).all()));
    expect(everything).not.toMatch(new RegExp(`Ana|203\\.0|${code}`));
  });

  it("why a room closed without a game", async () => {
    serve();
    const [ana, ben, cy] = [await open(1), await open(2), await open(3)];
    await create(ana);
    await ana.emitWithAck("room:leave");
    // The host leaves first.
    let { code } = await create(ana);
    await join(ben, code, "Ben");
    await join(cy, code, "Cy");
    for (const one of [ana, ben, cy]) await one.emitWithAck("room:leave");
    // The host waits until the last has gone.
    ({ code } = await create(ana));
    await join(ben, code, "Ben");
    for (const one of [ben, ana]) await one.emitWithAck("room:leave");
    // A bot is nobody who came.
    await create(ana);
    await ana.emitWithAck("room:addBot");
    await ana.emitWithAck("room:leave");
    const counts = await written({ "rooms/private": 4 });
    expect(counts).toMatchObject({ "unstarted/nobody-came": 2, "unstarted/host-left": 1, "unstarted/everyone-left": 1, "most/people": 3, "most/rooms": 1 });
  });

  it("no reason for a room whose game began, and that it isn't known after a restart", async () => {
    const saved = () => ({ saved: new SavedRooms(storage) });
    const storage = new MemoryStorage();
    serve({}, saved());
    const [ana, ben] = [await open(1), await open(2)];
    const { code } = await create(ana);
    await join(ben, code, "Ben");
    await ana.emitWithAck("game:start");
    for (const one of [ana, ben]) await one.emitWithAck("room:leave");
    const waiting = await create(ana);
    server.stop();
    opened.splice(0);
    serve({}, saved());
    const back = await open(1);
    expect((await back.emitWithAck("room:rejoin", { code: waiting.code, token: waiting.token, moves: 0 })).ok).toBe(true);
    await back.emitWithAck("room:leave");
    const counts = await written({ "unstarted/unknown": 1 });
    expect(Object.keys(counts).filter((what) => what.startsWith("unstarted/"))).toEqual(["unstarted/unknown"]);
  });

  it("who was kept out of a room and why, but not a name that is taken", async () => {
    serve();
    const [ana, ben, cy] = [await open(1), await open(2), await open(3)];
    const made = await ana.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "private" });
    if (!made.ok) throw new Error(made.error.message);
    const { code } = made.room;
    await join(ben, code, "Ana"); // taken
    await join(ben, code, "Ben");
    await join(cy, code, "Cy"); // full
    await join(cy, "ZZZZZZ", "Cy");
    await ana.emitWithAck("game:start");
    await join(cy, code, "Cy"); // begun
    const counts = await written({ "rooms/private": 1 });
    expect(Object.fromEntries(Object.entries(counts).filter(([what]) => what.startsWith("refused/")))).toEqual({ "refused/full": 1, "refused/not-found": 1, "refused/game-started": 1 });
  });

  it("a report that arrived, by its reason, and once however often it is sent", async () => {
    let works = false;
    serve({ sendReport: async () => works });
    const [ana, ben] = [await open(1), await open(2)];
    const { code, seatId } = await create(ana);
    await join(ben, code, "Ben");
    const report = () => ben.emitWithAck("chat:report", { playerId: seatId, reason: "spam" });
    await report();
    works = true;
    await report();
    await report();
    expect(await written({ "rooms/private": 1 })).toMatchObject({ "reports/spam": 1 });
  });

  it("how far each visitor came: a look, a room, a game, its end, another game", async () => {
    serve();
    const [ana, ben, cy, dee] = [await open(1), await open(2), await open(3), await open(4)];
    let { code } = await create(ana);
    await join(ben, code, "Ben");
    await join(cy, code, "Cy");
    await cy.emitWithAck("room:leave");
    await ana.emitWithAck("game:start");
    // Ben gives up: Ana has won, and played it to the end.
    await ben.emitWithAck("room:leave");
    await ana.emitWithAck("room:leave");
    void dee;
    await written({ "rooms/private": 1 });
    expect(stepsOf()).toEqual([0, 1, 2, 3]);
    const again = [await open(1), await open(2)];
    ({ code } = await create(again[0]!));
    await join(again[1]!, code, "Ben");
    await again[0]!.emitWithAck("game:start");
    await stats.flush();
    expect(stepsOf()).toEqual([0, 1, 2, 4]);
  });
});
