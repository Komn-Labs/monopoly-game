/** The sums of the games page, from rows whose sums are known by hand. */
import { beforeEach, describe, expect, it } from "vitest";
import type { CountriesAnswer, GamesAnswer } from "../adminApi.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { history } from "./history.js";
import { TABLES } from "./tables.js";
import type { Value } from "./stats.js";

const NOW = Date.parse("2026-12-28T18:00:00Z"); // a Monday
const MINUTE = 60_000;
let database: NodeStatsDatabase;
let made = 0;

/** A game of 40 minutes that Ana won against Ben, unless said otherwise. */
function game(started: string, more: Record<string, Value> = {}): void {
  const started_at = Date.parse(started);
  const minutes = Number(more.minutes ?? 40);
  delete more.minutes;
  const row: Record<string, Value> = {
    id: `g${++made}`, started_at, waited: 60, public: 1, players: 2, bots: 0, countries: '["DE","LK"]', characters: '["Blue","Red"]',
    settings: JSON.stringify({ auctions: true, doubleRentOnFullSet: true, collectRentInJail: true, holidayPot: false }), version: "v1",
    ended_at: started_at + minutes * MINUTE, ending: "winner", winner_bot: 0, winner_seat: 0, winner_set: "orange",
    written: 1, voice: 0, live: 0, back: 0, rounds: 20, turns: 40, houses: 10, auctions: 7, jail: 2, offers: 6, trades: 3, first_set: 9, first_out: 20, removals: "[]", ...more,
  };
  const columns = Object.keys(row);
  database.sqlite.prepare(`INSERT INTO games (${columns.join()}) VALUES (${columns.map(() => "?").join()})`).run(...Object.values(row));
}
const RUNNING = { ended_at: null, ending: null, winner_bot: null, winner_seat: null, winner_set: null, written: null, voice: null, live: null, rounds: null, houses: null, auctions: null, jail: null, trades: null, removals: null };

beforeEach(async () => {
  database = new NodeStatsDatabase();
  await database.write(TABLES.flat().map((sql) => [sql] as const));
});

const ask = async (asked: Record<string, string>): Promise<GamesAnswer> => {
  const { status, body } = await history(database, "/admin/api/games", new URLSearchParams({ days: "7", ...asked }), NOW);
  expect(status).toBe(200);
  return body as GamesAnswer;
};

describe("games", () => {
  it("are nothing before the first", async () => {
    const { since, days, now, latest } = await ask({});
    expect({ since, days, latest }).toEqual({ since: null, days: [], latest: [] });
    expect(now).toMatchObject({ games: 0, won: 0, seconds: null, average: null, waits: [0, 0, 0, 0], seats: [], tables: {} });
  });

  it("are summed for the period and the one before", async () => {
    game("2026-12-28T10:00:00Z");
    game("2026-12-28T11:00:00Z", { minutes: 20, rounds: 10, houses: 20, waited: 300, winner_seat: 1, winner_set: "red", live: 1, written: 0 });
    game("2026-12-27T21:30:00Z", { minutes: 10, ending: "everyone-left", winner_bot: null, winner_seat: null, winner_set: null, houses: 99, rounds: 3, removals: '[["left",2],["disconnected",3]]', characters: '["Red","Teal"]' });
    game("2026-12-28T17:55:00Z", { ...RUNNING, players: 1, bots: 3, waited: null });
    game("2026-12-20T10:00:00Z", { minutes: 60, removals: '[["idle",9]]' });
    game("2026-12-01T10:00:00Z"); // longer ago than either period
    const { since, days, now, before, latest } = await ask({});
    expect(since).toBe("2026-12-01");
    expect(days).toEqual([{ day: "2026-12-20", games: 1, won: 1 }, { day: "2026-12-27", games: 1, won: 0 }, { day: "2026-12-28", games: 3, won: 2 }]);
    expect(now).toMatchObject({
      games: 4, running: 1, won: 2, people: 7, withBots: 1, over: 3,
      endings: { winner: 2, "everyone-left": 1 },
      seconds: (70 / 3) * 60, rounds: 11, waited: 140, waits: [2, 0, 1, 0],
      tables: { 1: 1, 2: 3 },
      hours: { "1/10": 1, "1/11": 1, "0/21": 1, "1/17": 1 },
      characters: { Blue: 3, Red: 4, Teal: 1 },
      average: { houses: 15, auctions: 7, jail: 2, trades: 3 },
      talk: { written: 2, voice: 0, live: 1 },
      lengths: [0, 1, 1, 0, 0],
      removals: { left: 1, disconnected: 1 }, removalRounds: [2, 0, 0, 0],
      sets: { orange: 1, red: 1 },
      seats: [{ won: 1, fair: 1 }, { won: 1, fair: 1 }],
    });
    expect(before).toMatchObject({ games: 1, won: 1, seconds: 3600, removals: { idle: 1 }, removalRounds: [0, 0, 1, 0], lengths: [0, 0, 0, 0, 1] });
    expect(latest.map(({ startedAt, seconds, ending }) => [new Date(startedAt).toISOString().slice(5, 16), seconds, ending])).toEqual([
      ["12-28T17:55", null, null], ["12-28T11:00", 1200, "winner"], ["12-28T10:00", 2400, "winner"], ["12-27T21:30", 600, "everyone-left"],
    ]);
  });

  it("compare wins with a fair share, in games of different sizes", async () => {
    // One person with three bots, who has a quarter of a win; and two people with one bot.
    for (let i = 0; i < 4; i++) game("2026-12-28T10:00:00Z", { players: 1, bots: 3, winner_bot: i === 0 ? 0 : 1, winner_seat: i });
    game("2026-12-28T10:00:00Z", { players: 2, bots: 1, winner_bot: 1, winner_seat: 2 });
    game("2026-12-28T10:00:00Z", { players: 2, bots: 0 }); // only people: says nothing of bots
    const { sides, seats } = (await ask({})).now;
    expect(sides.people).toEqual({ won: 1, fair: expect.closeTo(1 + 2 / 3, 6) });
    expect(sides.bots).toEqual({ won: 4, fair: expect.closeTo(3 + 1 / 3, 6) });
    expect(seats).toEqual([
      { won: 2, fair: expect.closeTo(1 + 1 / 3 + 1 / 2, 6) },
      { won: 1, fair: expect.closeTo(1 + 1 / 3 + 1 / 2, 6) },
      { won: 2, fair: expect.closeTo(1 + 1 / 3, 6) },
      { won: 1, fair: expect.closeTo(1, 6) },
    ]);
    // Every win is somebody's, and so is every share.
    expect(seats.reduce((sum, { fair }) => sum + fair, 0)).toBeCloseTo(6);
  });

  it("say what a rule does to the length, of games with a winner", async () => {
    const pot = (holidayPot: boolean) => JSON.stringify({ auctions: true, doubleRentOnFullSet: false, collectRentInJail: true, holidayPot });
    game("2026-12-28T10:00:00Z", { settings: pot(true), minutes: 60 });
    game("2026-12-28T10:00:00Z", { settings: pot(true), minutes: 50 });
    game("2026-12-28T10:00:00Z", { settings: pot(false), minutes: 30 });
    game("2026-12-28T10:00:00Z", { settings: pot(true), minutes: 5, ending: "everyone-left", winner_bot: null });
    const { rules } = (await ask({})).now;
    expect(rules.holidayPot).toEqual({ games: 3, on: { games: 2, seconds: 3300 }, off: { games: 1, seconds: 1800 } });
    expect(rules.auctions).toMatchObject({ games: 4, on: { games: 3 }, off: { games: 0, seconds: null } });
    expect(rules.doubleRentOnFullSet).toMatchObject({ games: 0, off: { games: 3 } });
  });

  it("are narrowed by room, table and bots, and by nothing else", async () => {
    game("2026-12-28T10:00:00Z", { public: 0, players: 2, bots: 0 });
    game("2026-12-28T10:00:00Z", { public: 1, players: 1, bots: 3 });
    game("2026-12-28T10:00:00Z", { public: 1, players: 5, bots: 1 });
    const count = async (asked: Record<string, string>) => {
      const { now, latest, days } = await ask(asked);
      expect([latest.length, days.reduce((sum, { games }) => sum + games, 0)]).toEqual([now.games, now.games]);
      return now.games;
    };
    expect(await count({ room: "public" })).toBe(2);
    expect(await count({ room: "private" })).toBe(1);
    expect(await count({ table: "4" })).toBe(1);
    expect(await count({ table: "5" })).toBe(1);
    expect(await count({ bots: "without" })).toBe(1);
    expect(await count({ room: "public", bots: "with", table: "4" })).toBe(1);
    for (const [what, nonsense] of [["room", "x"], ["table", "1 OR 1=1"], ["table", "9"], ["bots", "'"]] as const) expect(await count({ [what]: nonsense })).toBe(3);
  });

  it("have their hours in the asker's time", async () => {
    game("2026-12-27T20:00:00Z");
    expect((await ask({ offset: "330" })).now.hours).toEqual({ "1/01": 1 }); // Sri Lanka: Monday, half past one
    expect((await ask({ offset: "-300" })).now.hours).toEqual({ "0/15": 1 });
    expect((await ask({ offset: "99999" })).now.hours).toEqual({ "0/20": 1 });
  });

  it("of today are compared with yesterday up to the same time", async () => {
    game("2026-12-28T10:00:00Z");
    game("2026-12-27T17:59:00Z");
    game("2026-12-27T18:01:00Z");
    const { now, before } = await ask({ days: "1" });
    expect([now.games, before.games]).toEqual([1, 1]);
  });

  it("of a browser's copy, whose start nobody knows, have no length", async () => {
    game("2026-12-28T10:00:00Z", { minutes: 0, waited: null });
    const { now, latest } = await ask({});
    expect(now).toMatchObject({ won: 1, seconds: null, waited: null, waits: [0, 0, 0, 0], lengths: [0, 0, 0, 0, 0] });
    expect(latest[0]!.seconds).toBeNull();
  });

  it("come with the rooms that were opened, and why some never began", async () => {
    const add = (day: string, what: string, which: string, count: number) => database.sqlite.prepare("INSERT INTO day_counts VALUES (?, ?, ?, ?)").run(day, what, which, count);
    add("2026-12-28", "rooms", "public", 3);
    add("2026-12-27", "rooms", "public", 2);
    add("2026-12-28", "unstarted", "host-left", 1);
    add("2026-12-10", "refused", "full", 9);
    expect((await ask({})).rooms).toEqual({ opened: { public: 5 }, unstarted: { "host-left": 1 }, refused: {} });
  });
});

describe("the players' countries", () => {
  it("count a player once a game, and a game once a country", async () => {
    game("2026-12-28T10:00:00Z", { countries: '["LK","LK","DE"]' });
    game("2026-12-27T10:00:00Z", { countries: '["LK"]' });
    game("2026-12-20T10:00:00Z", { countries: '["??"]' });
    const { body } = await history(database, "/admin/api/countries", new URLSearchParams({ days: "7" }), NOW);
    expect(body).toEqual({ now: { players: { LK: 3, DE: 1 }, games: { LK: 2, DE: 1 } }, before: { players: { "??": 1 }, games: { "??": 1 } } } satisfies CountriesAnswer);
  });
});
