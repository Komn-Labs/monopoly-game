/** The owner's links for posts: made, removed, and who is counted for one, with the real SQL. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_LINKS, MAX_LINK_NAME, type LinksAnswer, type PostLink } from "../adminApi.js";
import { sourceOf } from "../addresses.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { history } from "./history.js";
import { changeLinks } from "./links.js";
import { Stats } from "./stats.js";
import { TABLES } from "./tables.js";

const at = (time: string) => vi.setSystemTime(Date.parse(time));
let database: NodeStatsDatabase;
let stats: Stats;
beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse("2026-12-28T12:00:00Z") });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  database = new NodeStatsDatabase();
  stats = new Stats(database);
  await stats.flush();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const post = (sent: unknown) => changeLinks(database, "POST", null, async () => (typeof sent === "string" ? sent : JSON.stringify(sent)), Date.now());
const make = async (name = "Group A", place = "facebook") => (await post({ name, place })).body as PostLink;
const remove = (code: string | null) => changeLinks(database, "DELETE", code, async () => "", Date.now());
const links = async (days = "7") => ((await history(database, "/admin/api/links", new URLSearchParams({ days }), Date.now())).body as LinksAnswer).links;
/** How far those came who are counted for a link: `{ "fb-a-01": [1, 0, 0, 0, 0] }`. */
const counted = async (days?: string) => Object.fromEntries((await links(days)).map(({ code, steps }) => [code, steps]));

let people = 0;
const newcomer = () => `198.51.${100 + Math.floor(++people / 250)}.${(people % 250) + 1}`;
const come = (link: string | null, address = newcomer()) => stats.visit(sourceOf(address), "LK", { address, agent: "A browser", device: "phone", page: "home", link });

describe("a link", () => {
  it("is made for the next post in a group, with a code that says which", async () => {
    expect(await make()).toEqual({ code: "fb-a-01", place: "facebook", name: "Group A", post: 1, madeAt: Date.now() });
    expect(await make("  group   a ")).toMatchObject({ code: "fb-a-02", name: "Group A", post: 2 });
    expect(await make("Group A", "reddit")).toMatchObject({ code: "rd-a-01", post: 1 });
    expect(await make("Board Games & Köln, since 1999")).toMatchObject({ code: "fb-boardgamesko-01" });
  });

  it("has a code of its own, also for groups whose letters say the same, or none", async () => {
    const codes = [];
    for (const name of ["Fun!", "Fun?", "ශ්‍රී ලංකා", "தமிழ்", "Group"]) codes.push((await make(name)).code);
    expect(codes).toEqual(["fb-fun-01", "fb-fun2-01", "fb-g-01", "fb-g2-01", "fb-group-01"]);
  });

  it("isn't made of nonsense", async () => {
    const wrong = ["", "{", "null", "[]", {}, { place: "facebook" }, { place: "facebook", name: "  " }, { place: "facebook", name: "\u0000" }, { place: "facebook", name: "x".repeat(MAX_LINK_NAME + 1) }, { place: "facebook", name: 5 }, { place: "myspace", name: "A" }, { place: "toString", name: "A" }];
    for (const sent of wrong) expect((await post(sent)).status, JSON.stringify(sent)).toBe(400);
    expect(await links()).toEqual([]);
    expect((await post({ place: "other", name: "x".repeat(MAX_LINK_NAME) })).status).toBe(200);
  });

  it("isn't made when there are too many, until one is removed", async () => {
    database.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_LINKS}) INSERT INTO links (code, place, name, post, made_at) SELECT 'fb-x-' || i, 'facebook', 'X', i, 0 FROM n`);
    const { status, body } = await post({ place: "facebook", name: "X" });
    expect([status, body]).toEqual([409, { problem: expect.stringContaining(String(MAX_LINKS)) }]);
    await remove("fb-x-3");
    expect(await make("X")).toMatchObject({ code: `fb-x-${MAX_LINKS + 1}` });
  });

  it("is gone once removed, and no later post gets its code", async () => {
    await make();
    expect((await remove("fb-a-01")).status).toBe(200);
    expect((await remove("fb-a-01")).status).toBe(200);
    expect((await remove(null)).status).toBe(400);
    expect(await links()).toEqual([]);
    expect((await make()).code).toBe("fb-a-02");
  });

  it("can't be made or removed without a database, or when it doesn't answer", async () => {
    expect((await changeLinks(undefined, "POST", null, async () => "{}", 0)).status).toBe(503);
    vi.spyOn(database, "write").mockRejectedValue(new Error("down"));
    expect((await post({ place: "facebook", name: "A" })).status).toBe(503);
    expect((await remove("fb-a-01")).status).toBe(503);
  });
});

describe("a visitor who came by a link", () => {
  it("is counted for it, with how far they came, on the running day and after it", async () => {
    await make();
    come("fb-a-01");
    come("fb-a-01").joined();
    come("fb-a-01").began();
    come(null).finished();
    await stats.flush();
    const seen = { "fb-a-01": [1, 1, 1, 0, 0] };
    expect(await counted()).toEqual(seen);
    at("2026-12-29T12:00:00Z");
    await new Stats(database).flush();
    expect(database.sqlite.prepare("SELECT count(*) AS n FROM visits_today").get()).toEqual({ n: 0 });
    expect(await counted()).toEqual(seen);
    expect(await counted("1")).toEqual({ "fb-a-01": [0, 0, 0, 0, 0] });
    // The three have a kind of their own among the first pages, so that the kinds still add up to the visits.
    expect(database.counts("2026-12-28")).toMatchObject({ "page/post": 3, "page/home": 1, "country/LK": 4 });
    expect(Object.keys(database.counts("2026-12-28")).filter((kind) => kind.startsWith("link/"))).toHaveLength(3);
  });

  it("counts for the day they came, also just after midnight when that day isn't added up yet", async () => {
    await make();
    come("fb-a-01");
    await stats.flush();
    at("2026-12-29T00:30:00Z");
    expect([await counted("1"), await counted("2")]).toEqual([{ "fb-a-01": [0, 0, 0, 0, 0] }, { "fb-a-01": [1, 0, 0, 0, 0] }]);
  });

  it("isn't counted for a code nobody made, a removed one, or one that is none", async () => {
    await make();
    await make();
    await remove("fb-a-02");
    for (const code of ["fb-a-02", "fb-a-03", "x".repeat(33), "fb-a-01' OR 1=1", "", "FB-A-01"]) come(code);
    await stats.flush();
    expect(database.sqlite.prepare("SELECT DISTINCT link FROM visits_today").all()).toEqual([{ link: "" }]);
    expect(await counted()).toEqual({ "fb-a-01": [0, 0, 0, 0, 0] });
  });

  it("counts for the first link they came by that day, and as one visit", async () => {
    await make();
    await make();
    for (const code of ["fb-a-02", "fb-a-01"]) come(code, "203.0.113.1");
    await stats.flush();
    come("fb-a-01", "203.0.113.1");
    await stats.flush();
    // Also when the server has started again and knows nobody.
    stats = new Stats(database);
    come("fb-a-01", "203.0.113.1").joined();
    await stats.flush();
    expect(await counted()).toEqual({ "fb-a-02": [0, 1, 0, 0, 0], "fb-a-01": [0, 0, 0, 0, 0] });
  });

  it("counts for a link they came by after they had been here without one, and stays as far as they were", async () => {
    await make();
    const early = come(null, "203.0.113.1");
    early.began();
    early.finished();
    await stats.flush();
    stats = new Stats(database);
    come("fb-a-01", "203.0.113.1");
    await stats.flush();
    expect(await counted()).toEqual({ "fb-a-01": [0, 0, 0, 1, 0] });
  });

  it("counts for the owner's link after one that wasn't", async () => {
    await make();
    come("made-up", "203.0.113.1");
    await stats.flush();
    come("fb-a-01", "203.0.113.1");
    await stats.flush();
    expect(await counted()).toEqual({ "fb-a-01": [1, 0, 0, 0, 0] });
  });

  it("is written once, however many tabs say the same", async () => {
    await make();
    come("fb-a-01", "203.0.113.1");
    await stats.flush();
    const { asked } = database;
    come("fb-a-01", "203.0.113.1");
    await stats.flush();
    expect(database.asked).toBe(asked);
  });
});

it("a database from before the links gets them, and keeps the visitors of the day", async () => {
  const old = new NodeStatsDatabase();
  await old.write([["CREATE TABLE versions (version INTEGER PRIMARY KEY)"]]);
  for (let version = 0; version < 3; version++) await old.write([...TABLES[version]!.map((sql) => [sql] as const), ["INSERT INTO versions VALUES (?)", version + 1]]);
  await old.write([["INSERT INTO visits_today (day, visitor, country, device, page, via, hour, step) VALUES ('2026-12-28', 'mark', 'LK', 'phone', 'home', 'website', '09', 2)"]]);
  database = old;
  await new Stats(old).flush();
  expect(old.sqlite.prepare("SELECT link, step FROM visits_today").all()).toEqual([{ link: "", step: 2 }]);
  expect((await make()).code).toBe("fb-a-01");
});
