/** The admin page's pages of numbers: what they say for given sums. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CountriesAnswer, GameSums, GamesAnswer, LiveAnswer, LivePlayer, LiveRoom, VisitSums, VisitsAnswer } from "../../../server/src/adminApi.js";
import { CLOCK_TIMES } from "../../../server/src/clock.js";
import { STOPPED_MS, needsOf } from "./attention.js";
import { TimeChart, WorldMap, linesOf, runsOf, shadeOf, smooth } from "./Charts.js";
import { Countries } from "./CountriesPage.js";
import { Attention, Figures, GamesPart, OpenRooms, VisitsPart, leaderOf } from "./OverviewPage.js";
import { Shown } from "./Period.js";
import { Visitors } from "./VisitorsPage.js";
import { WORLD } from "./worldMap.js";

const TODAY = "2027-03-02";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const sums = (more: Partial<VisitSums> = {}): VisitSums => ({ country: {}, page: {}, via: {}, hour: {}, way: {}, ...more });

const VISITS: VisitsAnswer = {
  today: TODAY,
  since: "2027-01-01",
  days: [{ day: "2027-02-20", visits: 5 }, { day: "2027-02-27", visits: 6 }, { day: TODAY, visits: 4 }],
  now: sums({ country: { LK: 6, SG: 3, "??": 1 }, page: { home: 7, invite: 3 }, via: { website: 9, android: 1 }, hour: { "08": 4, "10": 6 }, way: { "phone/0": 4, "phone/3": 2, "computer/2": 4 } }),
  before: sums({ country: { LK: 5 }, hour: { "08": 2, "10": 3 } }),
};
const page = (answer: VisitsAnswer, days = 7, hour = 10) => text(renderToStaticMarkup(<Visitors answer={answer} days={days} hour={hour} />));

describe("Visitors", () => {
  it("shows how many came, the change, and how far they got", () => {
    const shown = page(VISITS);
    expect(shown).toContain("10 daily visits in all +100% against the 7 days before");
    expect(shown).toContain("Went into a room 6 (60%) 0 went no further (0%)");
    expect(shown).toContain("Played a game 6 (60%) 4 went no further (67%)");
    expect(shown).toContain("Phone 6 33% 33% Computer 4 100% 100% Tablet 0 0% 0%");
    expect(shown).toContain("Home page 7 (70%) Invite link 3 (30%)");
    // The unknown and our own posts are shown only when there are any.
    expect(shown).not.toMatch(/Not known|your posts/);
    expect(page({ ...VISITS, now: { ...VISITS.now, page: { home: 6, invite: 3, post: 1 } } })).toContain("Invite link 3 (30%) One of your posts 1 (10%)");
    expect(shown).not.toContain("Counted since");
  });

  it("compares today only as far as both days have come", () => {
    const shown = page(VISITS, 1, 10);
    expect(shown).toContain("10 so far today, by the hour of the first visit (UTC) +100% against yesterday, both until the last full hour");
    expect(shown).toContain("Yesterday");
  });

  it("says when there is nothing earlier, and since when it counts", () => {
    const young = page({ ...VISITS, since: "2027-02-27", days: VISITS.days.slice(1) });
    expect(young).toContain("Nothing earlier to compare with");
    expect(young).toContain("Counted since 27 Feb.");
    expect(young).toContain("26 Feb not counted");
    expect(young).not.toContain("The 7 days before");
  });

  it("shows zeros, not faults, for a period without a visit", () => {
    const empty = page({ ...VISITS, days: [], now: sums(), before: sums() });
    expect(empty).toContain("0 daily visits in all None in the 7 days before");
    expect(empty).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("Countries", () => {
  const players: CountriesAnswer = { now: { players: { LK: 4, MT: 2 }, games: { LK: 2, MT: 1 } }, before: { players: {}, games: {} } };
  const shown = (answer = VISITS, days = 7, played: CountriesAnswer | null = players) => text(renderToStaticMarkup(<Countries visits={answer} players={played} days={days} />));

  it("lists every country with its visits, share, change and players", () => {
    expect(shown()).toContain("Country Visits Share Change Players 🇱🇰 Sri Lanka 6 60% +20% 4 🇸🇬 Singapore 3 30% new 0 Country not known 1 10% new 0 🇲🇹 Malta 0 0% new 2");
  });

  it("says what the map leaves out", () => {
    expect(shown()).toContain("Not on the map: Singapore (3), Country not known (1).");
  });

  it("shows no change for a day that isn't over, or without a period before", () => {
    expect(shown(VISITS, 1)).toContain("Share Players");
    expect(shown({ ...VISITS, since: "2027-02-27" })).toContain("Share Players");
  });

  it("doesn't wait for the players", () => {
    expect(shown(VISITS, 7, null)).toContain("Sri Lanka 6 60% +20% …");
  });
});

const person = (name: string, more: Partial<LivePlayer> = {}): LivePlayer => ({ id: name, name, color: "#ef4444", bot: false, country: "LK", host: false, here: true, playing: null, ...more });
const inGame = (more: Partial<NonNullable<LivePlayer["playing"]>> = {}) => ({ money: 1500, worth: 1500, out: null, inJail: false, turn: false, won: false, ...more });
const NOW = Date.UTC(2027, 2, 2, 12);
const room = (more: Partial<LiveRoom>): LiveRoom => ({ code: "ABCD", visibility: "public", maxPlayers: 4, openedAt: NOW - 60_000, game: null, players: [person("Ana", { host: true }), person("Ben")], ...more });
const live = (rooms: LiveRoom[], more: Partial<LiveAnswer> = {}): LiveAnswer => ({ now: NOW, connections: 3, maxRooms: 100, stats: "working", saved: { now: 0, most: 80_000 }, counted: { now: 0, most: 10_000 }, rooms, ...more });
const game = { beganAt: NOW, round: 3, finished: false, movedAt: NOW };

describe("Needs attention", () => {
  const whats = (answer: LiveAnswer) => needsOf(answer).map(({ what }) => what);

  it("has nothing to say when all is well", () => {
    const well = live([room({}), room({ game, players: [person("Ana", { playing: inGame({ turn: true }) }), person("Ben", { here: false, playing: inGame() })] })]);
    expect(whats(well)).toEqual([]);
    expect(text(renderToStaticMarkup(<Attention live={well} />))).toContain("All is fine Looked at: rooms that wait long, players away on their turn, games that have stopped, players’ reports, the stats database, and the limits (2 rooms are open, there is room for 100).");
  });

  it("names a room that could have started 10 minutes ago", () => {
    const at = (minutes: number, players = 2) => whats(live([room({ openedAt: NOW - minutes * 60_000, players: room({}).players.slice(0, players) })]));
    expect(at(10)).toEqual(["Room ABCD was opened 10 min ago and hasn’t started"]);
    expect(at(9)).toEqual([]);
    // One player alone can't start.
    expect(at(30, 1)).toEqual([]);
    expect(whats(live([room({ openedAt: null })]))).toEqual([]);
  });

  it("names a person who is away on their turn, but no bot, nobody who is out, and not after the end", () => {
    const away = (more: Partial<LivePlayer>, playing = {}, on = game) => whats(live([room({ game: on, players: [person("Ana", { here: false, playing: inGame({ turn: true, ...playing }), ...more })] })]));
    expect(away({})).toEqual(["Ana is away, and it is their turn"]);
    expect(away({ bot: true })).toEqual([]);
    expect(away({ here: true })).toEqual([]);
    expect(away({}, { out: "bankrupt" })).toEqual([]);
    expect(away({}, {}, { ...game, finished: true })).toEqual([]);
  });

  it("names a game nobody has made a move in for longer than the server waits for a player, and leads to it", () => {
    const quiet = (ms: number, more = {}) => live([room({ game: { ...game, movedAt: NOW - ms, ...more }, players: [person("Ana", { here: false, playing: inGame({ turn: true }) })] })]);
    expect(whats(quiet(STOPPED_MS - 1))).toEqual(["Ana is away, and it is their turn"]);
    expect(needsOf(quiet(STOPPED_MS))).toMatchObject([{ what: "The game in room ABCD has stopped", why: expect.stringContaining("Nothing has happened in it for 2 min."), room: "ABCD" }]);
    expect(whats(quiet(STOPPED_MS, { finished: true }))).toEqual([]);
    // Not known: before the server last started.
    expect(whats(quiet(0, { movedAt: null }))).toEqual(["Ana is away, and it is their turn"]);
    expect(renderToStaticMarkup(<Attention live={quiet(STOPPED_MS)} />)).toContain('href="/admin/live/ABCD" aria-label="Look at room ABCD: The game');
    const { idleMs, returnMs, extraMs, auctionMs } = CLOCK_TIMES;
    expect(STOPPED_MS).toBeGreaterThan(Math.max(idleMs, returnMs + extraMs, auctionMs));
  });

  it("warns of lost numbers, and before the rooms run out", () => {
    expect(whats(live([], { stats: "failing" }))).toEqual(["Numbers are being lost"]);
    expect(whats(live([], { stats: "none" }))).toEqual([]);
    expect(whats(live([room({}), room({}), room({}), room({})], { maxRooms: 5 }))).toEqual(["4 of 5 rooms are open"]);
    expect(whats(live([room({}), room({}), room({})], { maxRooms: 5 }))).toEqual([]);
    expect(text(renderToStaticMarkup(<Attention live={live([], { stats: "full" })} />))).toContain("The rest is fine");
  });

  it("warns from 80% of what the server may write in a day", () => {
    const used = (saved: number, counted: number, stats: LiveAnswer["stats"] = "working") => whats(live([], { saved: { now: saved, most: 80_000 }, counted: { now: counted, most: 10_000 }, stats }));
    expect(used(63_999, 7_999)).toEqual([]);
    expect(used(64_000, 0)).toEqual(["64,000 of 80,000 saved changes are used today"]);
    expect(used(0, 8_000)).toEqual(["8,000 of 10,000 rows for statistics are used today"]);
    expect(used(0, 9_998, "full")).toEqual(["Numbers are being lost"]);
  });

  it("names players' reports, and leads to the Server page", () => {
    const well = live([]);
    expect(needsOf(well, {})).toEqual([]);
    expect(needsOf(well, null)).toEqual([]);
    expect(needsOf(well, { spam: 1 })[0]!.what).toBe("1 report about players since yesterday");
    const html = renderToStaticMarkup(<Attention live={well} reports={{ spam: 1, hate: 2 }} />);
    expect(text(html)).toContain("3 reports about players since yesterday Read them in Discord");
    expect(html).toContain('href="/admin/server" aria-label="Look at Server: 3 reports');
  });
});

const NO_SUMS = { games: 0, running: 0, won: 0, over: 0, people: 0, seconds: null } as unknown as GameSums;
const GAMES = {
  today: TODAY,
  since: "2027-01-01",
  days: [{ day: "2027-03-01", games: 4, won: 3 }],
  now: { ...NO_SUMS, games: 5, running: 1, won: 3, over: 4, people: 12, seconds: 2400 },
  before: { ...NO_SUMS, games: 4, won: 2, over: 4, seconds: 1800 },
} as unknown as GamesAnswer;

describe("Overview", () => {
  const figures = (visits: VisitsAnswer | null, games: GamesAnswer | null, days = 7) => text(renderToStaticMarkup(<Figures visits={visits} games={games} days={days} hour={10} />));

  it("shows the four numbers with their change; the share of winners is of the games that are over", () => {
    expect(figures(VISITS, GAMES)).toBe(
      "Daily visits 10 +100% against the 7 days before Games started 5 +25% against the 7 days before Had a winner 75% +25 points against the 7 days before Average game 40 min +33% against the 7 days before",
    );
  });

  it("says when a number is the same as before", () => {
    const shown = figures(null, { ...GAMES, before: { ...GAMES.now, games: 1000, won: 3, over: 4 } });
    expect(shown).toContain("Games started 5 −99% against the 7 days before Had a winner 75% The same as the 7 days before Average game 40 min The same as the 7 days before");
  });

  it("shows none that isn't known", () => {
    expect(figures(null, null)).toBe("Daily visits – Games started – Had a winner – Average game –");
    expect(figures({ ...VISITS, since: null }, { ...GAMES, since: null })).toBe("Daily visits – Games started – Had a winner – Average game –");
    const none = figures(VISITS, { ...GAMES, now: NO_SUMS });
    expect(none).toContain("Games started 0 −100%");
    expect(none).toContain("Had a winner – None in this time Average game – None in this time");
  });

  it("shows the visits, their countries, and the games", () => {
    const visits = text(renderToStaticMarkup(<VisitsPart answer={VISITS} days={7} hour={10} />));
    expect(visits).toContain("Sri Lanka 6 Singapore 3 Country not known 1");
    const games = (days: number) => text(renderToStaticMarkup(<GamesPart answer={GAMES} days={days} />));
    expect(games(7)).toContain("5 games with 12 players, 1 not over yet.");
    expect(games(7)).toContain("1 Mar 3 1");
    expect(games(1)).toContain("Had a winner 3 Ended without one 1 Not over yet 1");
  });

  it("shows the open rooms with who leads, not counting whoever is out", () => {
    const playing = room({ game, players: [person("Ana", { playing: inGame({ worth: 1000 }) }), person("Ben", { playing: inGame({ worth: 3000 }) }), person("Cy", { here: false, playing: inGame({ worth: 9000, out: "left" }) })] });
    expect(leaderOf(playing)).toEqual({ name: "Ben", share: 75 });
    expect(leaderOf(room({}))).toBeNull();
    expect(text(renderToStaticMarkup(<OpenRooms live={live([playing, room({ code: "EFGH", visibility: "private" })])} />))).toContain("ABCD Public 2 of 3 3 1 min Ben 75% EFGH Private 2 of 2 Waiting 1 min");
    expect(text(renderToStaticMarkup(<OpenRooms live={live([])} />))).toBe("Open rooms None right now.");
  });

  it("says why there are no numbers, and keeps the old ones when the server is gone", () => {
    const shown = (history: Parameters<typeof Shown<VisitsAnswer>>[0]["history"]) => text(renderToStaticMarkup(<Shown history={history} nothing="Nothing yet.">{({ today }) => <p>{today}</p>}</Shown>));
    expect(shown({ answer: null, problem: null })).toBe("Adding up the numbers…");
    expect(shown({ answer: null, problem: "no-stats" })).toContain("The stats database is missing");
    expect(shown({ answer: { ...VISITS, since: null }, problem: null })).toBe("Nothing yet.");
    expect(shown({ answer: VISITS, problem: "unreachable" })).toMatch(/can’t be reached.*These are the numbers from before that\. 2027-03-02/);
  });
});

describe("the charts", () => {
  it("draw lines across at round numbers, never more than five", () => {
    expect([1, 3, 9, 41, 100, 1989].map(linesOf)).toEqual([[0, 1], [0, 1, 2, 3], [0, 5, 10], [0, 20, 40, 60], [0, 50, 100], [0, 500, 1000, 1500, 2000]]);
    for (let highest = 1; highest < 3000; highest += 7) {
      const lines = linesOf(highest);
      expect(lines.length).toBeLessThanOrEqual(5);
      expect(lines.at(-1)).toBeGreaterThanOrEqual(highest);
    }
  });

  it("leave a gap where nothing was counted", () => {
    expect(runsOf([null, 1, 2, null, null, 3], (i, value) => [i, value])).toEqual([[[1, 1], [2, 2]], [[5, 3]]]);
  });

  it("never go above or below the points", () => {
    const heights = [...smooth([[0, 10], [30, 90], [60, 80], [90, 0]]).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, , y]) => Number(y));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...heights)).toBeLessThanOrEqual(90);
  });

  it("have every number in a table, the newest first", () => {
    const chart = renderToStaticMarkup(<TimeChart spans={[{ name: "1 Mar", short: "1 Mar", values: [1234], before: null }, { name: "2 Mar", short: "2 Mar", values: [null], before: 7 }]} series={["Daily visits"]} before="Before" />);
    expect(text(chart.slice(chart.indexOf("<table")))).toBe("Days Daily visits Before 2 Mar not counted 7 1 Mar 1,234 not counted");
    expect(chart).not.toContain("NaN");
  });

  it("colour a country by its visits beside the most", () => {
    expect([0, 1, 13, 31, 61, 100].map((count) => shadeOf(count, 100))).toEqual([0, 1, 2, 3, 4, 4]);
    const map = renderToStaticMarkup(<WorldMap visits={{ DE: 10, LK: 1 }} />);
    expect(map).toContain("--admin-map4)\" data-tip=\"Germany\n10 daily visits\"");
    expect(map).toContain("--admin-map1)\" data-tip=\"Sri Lanka\n1 daily visit\"");
  });
});

describe("the map of the world", () => {
  it("has each country once, by the letters Cloudflare uses", () => {
    const codes = WORLD.map(([code]) => code).filter((code) => code !== "");
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.length).toBeGreaterThan(170);
    // Letters no longer used are given in new ones here: DD, East Germany, is DE.
    for (const code of codes) expect(Intl.getCanonicalLocales(`und-${code}`)).toEqual([`und-${code}`]);
    for (const code of ["LK", "DE", "GB", "FR", "MM", "RS", "TL", "VN", "CD", "US"]) expect(codes).toContain(code);
  });
});
