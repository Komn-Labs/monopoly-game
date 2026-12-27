/** Players who agreed to be counted when they come back: the days, what is deleted, and what the admin page reads. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Again, ReturningAnswer } from "../adminApi.js";
import { sourceOf } from "../addresses.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { history } from "./history.js";
import { changeLinks } from "./links.js";
import { KEPT_DAYS, MAX_PLAYERS, MAX_PLAYERS_AN_ADDRESS, MAX_PLAYERS_IN_BATCH } from "./players.js";
import { mondayOf } from "./returningHistory.js";
import { HURRY_MS, MAX_HURRIED_A_DAY, MAX_STATS_ROWS_A_DAY, Stats, WRITE_EVERY_MS } from "./stats.js";

const at = (time: string) => vi.setSystemTime(Date.parse(time.includes("T") ? time : `${time}T12:00:00Z`));
/** The random number a browser keeps. */
const number = (n: number) => n.toString(16).padStart(32, "0");
const [ANN, BEN, CY] = [number(1), number(2), number(3)];

let database: NodeStatsDatabase;
let stats: Stats;
beforeEach(() => {
  vi.useFakeTimers();
  at("2026-12-01"); // a Tuesday
  vi.spyOn(console, "warn").mockImplementation(() => {});
  database = new NodeStatsDatabase();
  stats = new Stats(database);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let places = 0;
/** Someone who opened the page at an address, by a link for a post or not. */
const open = (address: string, link?: string) => stats.visit(sourceOf(address), "LK", { address, agent: "A browser", device: "phone", page: "home", link });
const play = async (who: string, { link = "", address = `198.51.100.${(++places % 250) + 1}` } = {}) => {
  stats.player(sourceOf(address), who, open(address, link));
  await stats.flush();
};
const rows = () => database.sqlite.prepare("SELECT first_day, last_day, link, day1, day7, day30 FROM players ORDER BY first_day, last_day").all().map((row) => ({ ...row }));
const counted = (day: string) => Object.fromEntries(Object.entries(database.counts(day)).filter(([kind]) => kind.startsWith("players/")));
const returning = async (days = "30") => (await history(database, "/admin/api/returning", new URLSearchParams({ days }), Date.now())).body as ReturningAnswer;
const shares = ({ players, day1, day7, day30 }: Again) => [players, `${day1.back}/${day1.due}`, `${day7.back}/${day7.due}`, `${day30.back}/${day30.due}`];

describe("a player who agreed", () => {
  it("is new on the first day and back on another, once a day however often they play", async () => {
    for (let game = 0; game < 3; game++) await play(ANN);
    stats = new Stats(database);
    await play(ANN);
    expect(counted("2026-12-01")).toEqual({ "players/new": 1 });
    at("2026-12-04");
    await play(ANN);
    await play(BEN);
    expect(counted("2026-12-04")).toEqual({ "players/back": 1, "players/new": 1 });
    expect(rows()).toEqual([
      { first_day: "2026-12-01", last_day: "2026-12-04", link: "", day1: 0, day7: 0, day30: 0 },
      { first_day: "2026-12-04", last_day: "2026-12-04", link: "", day1: 0, day7: 0, day30: 0 },
    ]);
  });

  it("is seen again on exactly the first, seventh and thirtieth day after, and stays so", async () => {
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-31", "2027-01-15"]) {
      at(day);
      await play(ANN);
      if (["2026-12-07", "2026-12-09"].includes(day)) await play(BEN);
    }
    expect(rows()).toMatchObject([{ first_day: "2026-12-01", day1: 1, day7: 1, day30: 1 }, { first_day: "2026-12-07", day1: 0, day7: 0, day30: 0 }]);
  });

  it("has days that begin at midnight UTC", async () => {
    at("2026-12-01T23:59:59Z");
    await play(ANN);
    at("2026-12-02T00:00:01Z");
    await play(ANN);
    at("2026-12-02T00:30:00Z");
    await play(BEN);
    at("2026-12-03T23:59:00Z");
    await play(BEN);
    expect(rows()).toMatchObject([{ first_day: "2026-12-01", last_day: "2026-12-02", day1: 1 }, { first_day: "2026-12-02", last_day: "2026-12-03", day1: 1 }]);
  });

  it("counts for the day they played, though it is written on the next", async () => {
    await stats.flush();
    at("2026-12-01T23:59:59Z");
    stats.player("a", ANN);
    at("2026-12-02T00:00:30Z");
    await stats.flush();
    expect(rows()).toMatchObject([{ first_day: "2026-12-01" }]);
    expect([counted("2026-12-01"), counted("2026-12-02")]).toEqual([{ "players/new": 1 }, {}]);
  });

  it("is kept with the owner's link they came by on the first day, and no other", async () => {
    await stats.flush();
    await changeLinks(database, "POST", null, async () => JSON.stringify({ place: "facebook", name: "Group A" }), Date.now());
    await play(ANN, { link: "fb-a-01" });
    await play(BEN, { link: "made-up" });
    at("2026-12-02");
    await play(BEN, { link: "fb-a-01" });
    expect(rows()).toMatchObject([{ last_day: "2026-12-01", link: "fb-a-01" }, { last_day: "2026-12-02", link: "" }]);
    await changeLinks(database, "DELETE", "fb-a-01", async () => "", 0);
    at("2026-12-03");
    await play(CY, { link: "fb-a-01" });
    expect(rows().at(-1)).toMatchObject({ first_day: "2026-12-03", link: "" });
  });

  it("came by the same post as their visit of that day: the first of the owner's, whatever the address says later, or after a restart", async () => {
    await stats.flush();
    for (const name of ["A", "B"]) await changeLinks(database, "POST", null, async () => JSON.stringify({ place: "facebook", name }), Date.now());
    const [home, work] = ["203.0.113.7", "203.0.113.8"];
    for (const address of [home, work]) open(address, "fb-a-01");
    await stats.flush();
    open(home, "made-up");
    await stats.flush();
    await play(ANN, { address: home, link: "fb-b-01" });
    stats = new Stats(database);
    await play(BEN, { address: work });
    expect(rows().map(({ link }) => link)).toEqual(["fb-a-01", "fb-a-01"]);
  });

  it("is in the database only by a hash of their number, and nothing that isn't such a number is", async () => {
    await play(ANN);
    expect(JSON.stringify(database.sqlite.prepare("SELECT * FROM players").all())).not.toContain(ANN);
    for (const wrong of ["", "1", `${ANN}0`, ANN.replace("1", "g"), "A".repeat(32), null, 5, {}, "' OR 1=1"]) stats.player("a", wrong);
    await stats.flush();
    expect(rows()).toHaveLength(1);
  });

  it("is counted once when the write only seemed to fail", async () => {
    await stats.flush();
    const { write } = database;
    vi.spyOn(database, "write").mockImplementationOnce(async (statements) => {
      await write.call(database, statements);
      throw new Error("no answer");
    });
    await play(ANN);
    await stats.flush();
    expect([rows().length, counted("2026-12-01")]).toEqual([1, { "players/new": 1 }]);
  });

  it("isn't lost when the database is down for a while", async () => {
    await stats.flush();
    vi.spyOn(database, "write").mockRejectedValueOnce(new Error("down"));
    await play(ANN);
    expect(rows()).toHaveLength(0);
    await stats.flush();
    expect(rows()).toHaveLength(1);
  });

  it("is one of a limited number a day, and from one address", async () => {
    for (let n = 1; n <= MAX_PLAYERS_AN_ADDRESS + 5; n++) stats.player("one", number(n));
    for (let n = 1; n <= MAX_PLAYERS + 5; n++) stats.player(`other ${n}`, number(10_000 + n));
    for (let batch = 0; batch <= MAX_PLAYERS / MAX_PLAYERS_IN_BATCH; batch++) await stats.flush();
    expect(rows()).toHaveLength(MAX_PLAYERS);
    at("2026-12-02");
    for (let n = 1; n <= MAX_PLAYERS_AN_ADDRESS + 5; n++) stats.player("one", number(n));
    await stats.flush();
    expect(counted("2026-12-02")).toEqual({ "players/back": MAX_PLAYERS_AN_ADDRESS });
  });
});

describe("a player who changed their mind", () => {
  it("is deleted, and told so only then", async () => {
    await play(ANN);
    await play(BEN);
    let done = false;
    void stats.forgetPlayer(ANN).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(HURRY_MS - 1000);
    expect([done, rows().length]).toEqual([false, 2]);
    await vi.advanceTimersByTimeAsync(2000);
    expect([done, rows().length]).toEqual([true, 1]);
  });

  it("is never written if that hadn't happened yet, not even when the write before failed", async () => {
    await stats.flush();
    stats.player("a", ANN);
    void stats.forgetPlayer(ANN);
    stats.player("a", ANN);
    await stats.flush();
    // Also not after a restart of the server, which doesn't know whom it counted.
    stats = new Stats(database);
    await stats.flush();
    void stats.forgetPlayer(ANN);
    stats.player("a", ANN);
    await stats.flush();
    expect([rows(), counted("2026-12-01")]).toEqual([[], {}]);

    vi.spyOn(database, "write").mockImplementationOnce(async () => {
      void stats.forgetPlayer(BEN);
      throw new Error("down");
    });
    stats.player("a", BEN);
    await stats.flush();
    await stats.flush();
    expect([rows(), counted("2026-12-01")]).toEqual([[], {}]);
  });

  it("is deleted later when the database is down, and not told before", async () => {
    await play(ANN);
    vi.spyOn(database, "write").mockRejectedValueOnce(new Error("down"));
    let done = false;
    const gone = stats.forgetPlayer(ANN).then(() => (done = true));
    await stats.flush();
    expect([done, rows().length]).toEqual([false, 1]);
    await stats.flush();
    await gone;
    expect(rows()).toEqual([]);
  });

  it("is deleted on a day whose rows are used up, too, when nothing else is written", async () => {
    await play(ANN);
    database.sqlite.exec(`UPDATE day_counts SET count = ${MAX_STATS_ROWS_A_DAY} WHERE what = 'rows'`);
    stats = new Stats(database);
    stats.player("a", BEN);
    const gone = stats.forgetPlayer(ANN);
    await stats.flush();
    await expect(Promise.race([gone.then(() => "gone"), Promise.resolve().then(() => vi.advanceTimersByTimeAsync(1000)).then(() => "still there")])).resolves.toBe("gone");
    expect([rows(), stats.check()]).toEqual([[], "full"]);
    // Ben isn't lost: he waits for the next day.
    at("2026-12-02");
    await stats.flush();
    expect(rows()).toMatchObject([{ first_day: "2026-12-01" }]);
  });

  it("or a program that makes up numbers can hurry the server only so often a day", async () => {
    await stats.flush();
    const write = vi.spyOn(database, "write");
    // One every ten seconds, as the limits allow, for two hours.
    const flood = async () => {
      for (let n = 0; n < 720; n++) {
        void stats.forgetPlayer(number(1_000_000 + n));
        await vi.advanceTimersByTimeAsync(10_000);
      }
    };
    await flood();
    const most = MAX_HURRIED_A_DAY + (2 * 3_600_000) / WRITE_EVERY_MS;
    expect(write.mock.calls.length).toBeLessThanOrEqual(most);
    // Whoever asks then is deleted with the next write.
    await play(ANN);
    let done = false;
    void stats.forgetPlayer(ANN).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(WRITE_EVERY_MS + 1000);
    expect([done, rows()]).toEqual([true, []]);
    // The next day it is soon again.
    at("2026-12-02");
    await play(BEN);
    void stats.forgetPlayer(BEN);
    await vi.advanceTimersByTimeAsync(HURRY_MS + 1000);
    expect(rows()).toEqual([]);
  });

  it("and says so twice is told twice", async () => {
    await play(ANN);
    const both = Promise.all([stats.forgetPlayer(ANN), stats.forgetPlayer(ANN)]);
    await stats.flush();
    await expect(Promise.race([both, Promise.resolve().then(() => vi.advanceTimersByTimeAsync(1000))])).resolves.toHaveLength(2);
  });

  it("whose number is none, or unknown, is told at once or after a look", async () => {
    await expect(stats.forgetPlayer("nonsense")).resolves.toBeUndefined();
    const unknown = stats.forgetPlayer(CY);
    await stats.flush();
    await expect(unknown).resolves.toBeUndefined();
  });
});

it("nobody is kept longer than 13 months after their first day", async () => {
  await play(ANN);
  const later = (days: number) => vi.setSystemTime(Date.parse("2026-12-01T12:00:00Z") + days * 86_400_000);
  later(KEPT_DAYS);
  await play(ANN);
  expect(rows()).toHaveLength(1);
  later(KEPT_DAYS + 1);
  await play(BEN);
  expect(rows()).toMatchObject([{ first_day: "2028-01-01" }]);
});

describe("what the admin page reads", () => {
  it("a week begins on Monday", () => {
    expect(["2026-11-30", "2026-12-01", "2026-12-06", "2026-12-07"].map(mondayOf)).toEqual(["2026-11-30", "2026-11-30", "2026-11-30", "2026-12-07"]);
  });

  it("the shares are of those for whom the day is over", async () => {
    await play(ANN);
    await play(BEN);
    at("2026-12-02");
    await play(ANN);
    await play(CY);
    // Day 1 isn't over for the first two, though one has played on it.
    expect(shares((await returning()).all)).toEqual([3, "0/0", "0/0", "0/0"]);
    at("2026-12-03");
    expect(shares((await returning()).all)).toEqual([3, "1/2", "0/0", "0/0"]);
    at("2026-12-08");
    await play(ANN);
    at("2026-12-09");
    await play(CY);
    const { all, weeks } = await returning();
    expect(shares(all)).toEqual([3, "1/3", "1/2", "0/0"]);
    expect(weeks.map(({ week }) => week)).toEqual(["2026-11-30"]);
  });

  it("the weeks are those of the first game, the newest first, twelve at most", async () => {
    await play(ANN);
    at("2026-12-07");
    await play(BEN);
    await play(ANN);
    expect((await returning()).weeks.map((one) => [one.week, one.players])).toEqual([["2026-12-07", 1], ["2026-11-30", 1]]);
    at("2027-02-21"); // the Sunday of the twelfth week
    expect((await returning()).weeks).toHaveLength(2);
    at("2027-02-22");
    expect((await returning()).weeks.map(({ week }) => week)).toEqual(["2026-12-07"]);
    expect((await returning()).all.players).toBe(2);
  });

  it("the days, how many different players there were, and how many played whatever they said", async () => {
    const visit = (address: string) => stats.visit(sourceOf(address), "LK", { address, agent: "A browser" });
    visit("203.0.113.1").began();
    await stats.flush();
    at("2026-12-03");
    // The counting begins here: the one before was never asked.
    for (const address of ["203.0.113.1", "203.0.113.2", "203.0.113.3"]) visit(address).began();
    visit("203.0.113.4").joined();
    await play(ANN);
    at("2026-12-04");
    visit("203.0.113.1").began();
    visit("203.0.113.4").joined();
    await play(ANN);
    await play(BEN);
    const { since, days, active, played } = await returning("7");
    expect({ since, days, active, played }).toEqual({ since: "2026-12-03", days: [{ day: "2026-12-03", fresh: 1, back: 0 }, { day: "2026-12-04", fresh: 1, back: 1 }], active: 2, played: 4 });
    at("2026-12-12");
    await play(CY);
    expect(await returning("7")).toMatchObject({ active: 1, played: 0 });
  });

  it("by the post they came by, without those whose link was removed", async () => {
    await stats.flush();
    const make = (name: string) => changeLinks(database, "POST", null, async () => JSON.stringify({ place: "reddit", name }), Date.now());
    await make("A");
    await make("B");
    await play(ANN, { link: "rd-a-01" });
    await play(BEN, { link: "rd-b-01" });
    await play(CY);
    await play(number(4));
    await changeLinks(database, "DELETE", "rd-b-01", async () => "", 0);
    at("2026-12-03");
    const { links, all } = await returning();
    expect(links.map((one) => [one.link, ...shares(one)])).toEqual([[null, 2, "0/2", "0/0", "0/0"], [{ code: "rd-a-01", place: "reddit", name: "A", post: 1 }, 1, "0/1", "0/0", "0/0"]]);
    expect(all.players).toBe(4);
  });

  it("nothing yet is zeros", async () => {
    await stats.flush();
    expect(await returning()).toMatchObject({ since: null, days: [], active: 0, played: 0, all: { players: 0, day1: { due: 0, back: 0 } }, weeks: [], links: [] });
  });
});
