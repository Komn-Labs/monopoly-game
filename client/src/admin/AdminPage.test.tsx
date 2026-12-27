/** The admin page's words and numbers. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LiveAnswer, LivePlayer } from "../../../server/src/adminApi.js";
import { countryFlag, countryName } from "./countries.js";
import { Login, Shell } from "./AdminPage.js";
import { LivePage, countsOf, lasted, playerWords } from "./LivePage.js";
import type { Now } from "./live.js";
import { PAGE_NAMES, pageOf, pathOf, type PageName } from "./pages.js";
import { parseRoute } from "../route.js";

const NOW = Date.UTC(2026, 11, 27, 12);
const MINUTE = 60_000;
const person = (name: string, more: Partial<LivePlayer> = {}): LivePlayer => ({ id: name, name, color: "#ef4444", bot: false, country: "??", host: false, here: true, playing: null, ...more });
const playing = (more: Partial<NonNullable<LivePlayer["playing"]>> = {}) => ({ money: 1500, worth: 1740, out: null, inJail: false, turn: false, won: false, ...more });

const LIVE: LiveAnswer = {
  now: NOW,
  connections: 9,
  maxRooms: 100,
  stats: "working",
  saved: { now: 1200, most: 80_000 },
  counted: { now: 90, most: 10_000 },
  rooms: [
    {
      code: "ABCD", visibility: "public", maxPlayers: 4, openedAt: NOW - 70 * MINUTE,
      game: { beganAt: NOW - 65 * MINUTE, round: 12, finished: false, movedAt: NOW - 20_000 },
      players: [person("Ana", { country: "LK", host: true, playing: playing({ turn: true }) }), person("Ben", { here: false, playing: playing({ out: "left", money: 77 }) }), person("Robo", { bot: true, country: null, here: false, playing: playing() })],
    },
    { code: "EFGH", visibility: "public", maxPlayers: 2, openedAt: null, game: { beganAt: null, round: 30, finished: true, movedAt: null }, players: [person("Dee", { playing: playing({ won: true }) })] },
    { code: "KXBWQZ", visibility: "private", maxPlayers: 6, openedAt: NOW - 3 * MINUTE, game: null, players: [person("Wim", { host: true }), person("Xia", { here: false })] },
  ],
};

/** What a reader sees, without the tags. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("Live", () => {
  it("counts games being played, rooms that wait, and people whose page is connected", () => {
    expect(countsOf(LIVE)).toEqual({ games: 1, waiting: 1, people: 3 });
    const shown = text(renderToStaticMarkup(<LivePage live={LIVE} />));
    expect(shown).toContain("Games now 1 ");
    expect(shown).toContain("People in rooms 3 9 pages connected in all");
    expect(shown).toContain("Rooms waiting 1 ");
    expect(shown).toContain("Open rooms 3 Room for 100");
  });

  it("shows each room: its code, kind, stage, how long, and its players", () => {
    const shown = text(renderToStaticMarkup(<LivePage live={LIVE} />));
    expect(shown).toContain("ABCD Playing, round 12 Public Began 1 h 5 min ago Player Money Worth A Ana 🇱🇰 Sri Lanka Host, connected, their turn $1,500 $1,740");
    expect(shown).toContain("EFGH Finished, round 30 Public Start not known");
    expect(shown).toContain("KXBWQZ Waiting Private Opened 3 min ago 2 of 6 seats taken");
  });

  it("shows no money for a player who is out", () => {
    expect(renderToStaticMarkup(<LivePage live={LIVE} />)).not.toContain("$77");
  });

  it("shows where each person is, and nothing for a bot", () => {
    const html = renderToStaticMarkup(<LivePage live={LIVE} />);
    expect(text(html)).toContain("B Ben Country not known Player, left the game");
    expect(text(html)).toContain("R Robo Bot");
    expect([countryName("DE"), countryName("GB"), countryName("??"), countryName("QQ")]).toEqual(["Germany", "United Kingdom", "Country not known", "Country not known"]);
    expect([countryFlag("DE"), countryFlag("??")]).toEqual(["🇩🇪", ""]);
  });

  it("opens a game, but not a room that waits for one", () => {
    const html = renderToStaticMarkup(<LivePage live={LIVE} />);
    expect([...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, path]) => path)).toEqual(["/admin/live/ABCD", "/admin/live/EFGH"]);
  });

  it("says so when no room is open", () => {
    expect(text(renderToStaticMarkup(<LivePage live={{ ...LIVE, rooms: [] }} />))).toContain("No rooms are open right now");
  });

  it("says how the stats database is", () => {
    const foot = (stats: LiveAnswer["stats"]) => /<p class="(admin__foot[^"]*)">([^<]*)</.exec(renderToStaticMarkup(<LivePage live={{ ...LIVE, stats }} />))!.slice(1);
    expect(foot("working")).toEqual(["admin__foot", "Stats database: working."]);
    expect(foot("none")[1]).toContain("nothing is counted");
    for (const bad of ["failing", "full"] as const) expect(foot(bad)[0]).toContain("admin__problem");
  });

  it("says what each player is and does", () => {
    expect(playerWords(person("a", { host: true }))).toBe("Host, connected");
    expect(playerWords(person("a", { here: false }))).toBe("Player, away");
    expect(playerWords(person("a", { bot: true, here: false }))).toBe("Bot");
    expect(playerWords(person("a", { here: false, playing: playing({ inJail: true, turn: true }) }))).toBe("Player, away, their turn, in jail");
    expect(playerWords(person("a", { playing: playing({ out: "bankrupt" }) }))).toBe("Player, went bankrupt, still watching");
    expect(playerWords(person("a", { here: false, playing: playing({ out: "kicked" }) }))).toBe("Player, voted out");
    expect(playerWords(person("a", { playing: playing({ won: true }) }))).toBe("Player, connected, won the game");
  });

  it("says how long in minutes and hours", () => {
    expect([0, MINUTE - 1, MINUTE, 59 * MINUTE, 60 * MINUTE, 125 * MINUTE].map(lasted)).toEqual(["just now", "just now", "1 min", "59 min", "1 h 0 min", "2 h 5 min"]);
  });
});

describe("the page round it", () => {
  const look = { dark: false, change: () => {} };
  type Shown = Now<LiveAnswer>;
  const frame = (now: Shown, page: PageName = "live", room: string | null = null) =>
    renderToStaticMarkup(
      <Shell page={page} room={room} games={1} now={now} look={look} days={7} onDays={() => {}} onLogOut={() => {}}>
        {now.answer && <LivePage live={now.answer} />}
      </Shell>,
    );
  const shell = (now: Shown) => text(frame(now));

  it("keeps the last numbers when the server is out of reach, and says how old they are", () => {
    expect(shell({ answer: null, at: 0, lost: false })).toContain("Asking the server");
    expect(shell({ answer: null, at: 0, lost: true })).toContain("Can’t reach the server, trying again");
    expect(shell({ answer: LIVE, at: Date.now(), lost: false })).toContain("Updated 0 s ago");
    const lost = shell({ answer: LIVE, at: Date.now() - 2 * MINUTE, lost: true });
    expect(lost).toContain("Can’t reach the server: numbers from 2 min ago");
    expect(lost).toContain("ABCD");
  });

  it("lists every page in the menu, marks the open one, and counts the games being played", () => {
    const html = frame({ answer: LIVE, at: 0, lost: false }, "countries");
    const menu = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
    expect([...menu.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, path]) => path)).toEqual(PAGE_NAMES.map(pathOf));
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/href="\/admin\/countries" title="Countries" aria-current="page"/);
    expect(html).toContain('aria-label="1 being played"');
    expect(text(html)).toContain("Where visitors and players come from");
  });

  it("names the room that is opened, leads back, and keeps Live marked in the menu", () => {
    const html = frame({ answer: LIVE, at: 0, lost: false }, "live", "ABCD");
    expect(html).toContain("<h1>Room ABCD</h1>");
    expect(text(html)).toContain("nothing here changes it Back to all rooms");
    expect(html).toMatch(/href="\/admin\/live" title="Live" aria-current="page"/);
  });

  it("offers a period only for pages about one", () => {
    expect(frame({ answer: LIVE, at: 0, lost: false }, "visitors")).toMatch(/aria-pressed="true">7 days/);
    expect(frame({ answer: LIVE, at: 0, lost: false }, "live")).not.toContain('aria-label="Period"');
  });

  it("opens the page of the address, and the overview for one it doesn't know", () => {
    expect(["", "live", "visitors", "countries", "nothing", "constructor"].map(pageOf)).toEqual(["overview", "live", "visitors", "countries", "overview", "overview"]);
    for (const name of PAGE_NAMES) expect(parseRoute(pathOf(name), "")).toEqual({ page: "admin", view: name === "overview" ? "" : name });
  });

  it("asks for the key, and says why one was refused", () => {
    expect(text(renderToStaticMarkup(<Login refused={null} onOpen={() => {}} />))).toContain("Admin key");
    expect(text(renderToStaticMarkup(<Login refused="wrong-key" onOpen={() => {}} />))).toContain("That key isn’t right");
    expect(text(renderToStaticMarkup(<Login refused="not-set-up" onOpen={() => {}} />))).toContain("ADMIN_KEY");
  });
});
