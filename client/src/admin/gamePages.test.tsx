/** The admin page's Games, Fair play, and what stands out: what they say for given sums. */
import { PLAYER_COLORS } from "@game/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GameSums, GamesAnswer, LatestGame, Share, VisitSums, VisitsAnswer } from "../../../server/src/adminApi.js";
import { TOKENS } from "../board/PlayerToken.js";
import { Heat, weekOf } from "./Charts.js";
import { Fair } from "./FairPage.js";
import { MOST_FINDINGS, findingsOf, isUnfair } from "./findings.js";
import { Games, Narrow } from "./GamesPage.js";
import { ALL_GAMES, askedFor, isNarrowed, zoneName } from "./narrowed.js";
import { StandsOut } from "./OverviewPage.js";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const rule = (games: number, on: number, off: number, minutes = [40, 40]) => ({ games, on: { games: on, seconds: on ? minutes[0]! * 60 : null }, off: { games: off, seconds: off ? minutes[1]! * 60 : null } });

const sums = (more: Partial<GameSums> = {}): GameSums => ({
  games: 0, running: 0, won: 0, endings: {}, people: 0, withBots: 0, seconds: null, rounds: null, waited: null, waits: [0, 0, 0, 0], tables: {}, hours: {}, characters: {},
  average: null, over: 0, talk: { written: 0, voice: 0, live: 0 },
  rules: { auctions: rule(0, 0, 0), doubleRentOnFullSet: rule(0, 0, 0), collectRentInJail: rule(0, 0, 0), holidayPot: rule(0, 0, 0) },
  lengths: [0, 0, 0, 0, 0], removals: {}, removalRounds: [0, 0, 0, 0], sides: { people: { won: 0, fair: 0 }, bots: { won: 0, fair: 0 } }, seats: [], sets: {}, ...more,
});
const answer = (now: Partial<GameSums> = {}, more: Partial<GamesAnswer> = {}): GamesAnswer => ({
  today: "2027-03-02", since: "2027-01-01", days: [{ day: "2027-03-01", games: 5, won: 3 }], now: sums(now), before: sums({ games: 8 }), rooms: { opened: {}, unstarted: {}, refused: {} }, latest: [], ...more,
});

const LATEST: LatestGame = { startedAt: Date.UTC(2027, 2, 2, 9), seconds: 2400, people: 1, bots: 2, public: true, rounds: 21, ending: "winner", botWon: true };
const FULL = answer(
  {
    games: 10, running: 2, won: 6, over: 8, people: 21, withBots: 4, seconds: 2400, rounds: 20.4, waited: 150, waits: [6, 3, 0, 1], tables: { 1: 2, 3: 8 }, characters: { Red: 3, Teal: 6, Black: 1, unknown: 2 },
    average: { houses: 12.25, auctions: 3, jail: 1.5, trades: 0.5 }, talk: { written: 4, voice: 1, live: 2 }, lengths: [0, 1, 3, 2, 0],
    rules: { auctions: rule(9, 6, 0), doubleRentOnFullSet: rule(10, 6, 0), collectRentInJail: rule(5, 3, 3), holidayPot: rule(4, 2, 4) },
    endings: { winner: 6, "everyone-left": 2 }, removals: { left: 3, disconnected: 1 }, removalRounds: [2, 1, 0, 1],
  },
  { rooms: { opened: { public: 9, private: 6 }, unstarted: { "nobody-came": 2, "host-left": 1, unknown: 1 }, refused: { full: 3, "game-started": 1 } }, latest: [LATEST, { ...LATEST, ending: "everyone-left", people: 2, bots: 0, public: false, botWon: false }, { ...LATEST, ending: null, seconds: null, rounds: null }] },
);
const page = (given = FULL, days = 7, narrowed = false) => text(renderToStaticMarkup(<Games answer={given} days={days} narrowed={narrowed} offset={330} />));

describe("Games", () => {
  it("shows how many, the share of winners among those that are over, and the averages", () => {
    expect(page()).toContain("+25% against the 7 days before. 2 are not over yet. 10 Games 75% Had a winner 40 min Average length 20 Average rounds 40% With bots");
  });

  it("shows how rooms become games, and why not, losing none it can't name", () => {
    expect(page()).toContain("15 Rooms opened 73% Became a game, or still wait 4 Closed without a game");
    expect(page()).toContain("Nobody else came 2 (50%) The host left 1 (25%) The others left again 0 (0%) Not known 1 (25%)");
    expect(page()).toContain("The game had already started 1 (25%) The room was full 3 (75%)");
    // A room without a game had no table: beside some games only, it would mislead.
    expect(page(FULL, 7, true)).not.toContain("Rooms opened");
    expect(page(FULL, 7, true)).toContain("only when all games are chosen");
  });

  it("names its groups as the server makes them", () => {
    expect(page()).toContain("From opening the room to the start: 3 min on average Under 2 min 6 (60%) 2 to 5 min 3 (30%) 5 to 10 min 0 (0%) 10 min or more 1 (10%)");
    expect(page()).toContain("Under 15 min 0 (0%) 15 to 30 min 1 (17%) 30 to 45 min 3 (50%) 45 to 60 min 2 (33%) 60 min or more 0 (0%)");
    expect(page()).toContain("Rounds 1 to 3 2 (50%) Rounds 4 to 8 1 (25%) Rounds 9 to 15 0 (0%) Round 16 or later 1 (25%)");
  });

  it("shows what happens in a game, how players talk, and the rules", () => {
    expect(page()).toContain("Houses and hotels built 12.3 Auctions 3.0 Times in jail 1.5 Trades agreed 0.5");
    expect(page()).toContain("Written messages 50% Live chat 25% Voice messages 13%");
    expect(page()).toContain("Auctions 90% Double rent on full sets 100% Holiday pot 40% Collect rent in jail 50%");
  });

  it("names the characters by their colours", () => {
    expect(PLAYER_COLORS).toHaveLength(TOKENS.length);
    expect(page()).toContain("Dog 3 (25%)");
    expect(page()).toContain("Vaultor 6 (50%) Vesper 1 (8%)");
  });

  it("lists the latest games, without a name", () => {
    expect(page()).toMatch(/A bot won 1 person, 2 bots Public 21 40 min .* Everyone left 2 people Private 21 40 min .* Not over yet 1 person, 2 bots Public – –/);
  });

  it("shows no faults for a time without games", () => {
    const empty = page(answer({}, { days: [], before: sums() }));
    expect(empty).toContain("0 Games – Had a winner – Average length – Average rounds – With bots");
    expect(empty).not.toMatch(/NaN|Infinity|undefined|null/);
  });
});

describe("the choice of games", () => {
  it("is asked of the server, with the hours in this browser's time", () => {
    expect(askedFor(ALL_GAMES, 330)).toBe("&offset=330");
    expect(askedFor({ room: "private", table: "5", bots: "with" }, -60)).toBe("&offset=-60&room=private&table=5&bots=with");
    expect([isNarrowed(ALL_GAMES), isNarrowed({ ...ALL_GAMES, table: "3" })]).toEqual([false, true]);
    expect([330, 0, -210, 60].map(zoneName)).toEqual(["GMT+5:30", "GMT+0", "GMT−3:30", "GMT+1"]);
  });

  it("says how many games are left", () => {
    const shown = (games: number | null) => text(renderToStaticMarkup(<Narrow narrowed={ALL_GAMES} onNarrow={() => {}} games={games} />));
    expect(shown(1)).toMatch(/With bots 1 game$/);
    expect(shown(null)).toMatch(/With bots$/);
  });
});

describe("the hours games start", () => {
  it("begin the week on Monday, where the server's begins on Sunday", () => {
    const week = weekOf({ "0/21": 7, "1/00": 2 });
    expect(week.map(({ day }) => day)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    expect([week[0]!.games[0], week[6]!.games[21], week[0]!.games[21]]).toEqual([2, 7, 0]);
    expect(renderToStaticMarkup(<Heat hours={{ "0/21": 7 }} />)).toContain('--admin-map4)" data-tip="Sunday 21:00\n7 games started"');
  });
});

describe("Fair play", () => {
  const share = (won: number, fair: number): Share => ({ won, fair });
  const fair = (now: Partial<GameSums>) => text(renderToStaticMarkup(<Fair now={sums(now)} />));

  it("sets wins beside a fair share, and leaves out places with too few games", () => {
    const shown = fair({ won: 60, sides: { people: share(12, 15), bots: share(18, 15) }, seats: [share(30, 24), share(20, 24), share(10, 9.9)] });
    expect(shown).toContain("in 30 games with both");
    expect(shown).toContain("People 80% Won 12, a fair share is 15 Bots 120% Won 18, a fair share is 15");
    expect(shown).toContain("First 125% Won 30, a fair share is 24 Second 83%");
    expect(shown).not.toContain("Third");
    expect(shown).toContain("60 games with a winner in this time. That is few");
    expect(fair({ won: 100 })).toContain("Small differences can still be chance");
  });

  it("says when there are too few games, also for a rule", () => {
    const shown = fair({ sides: { people: share(5, 4), bots: share(3, 4) }, seats: [share(4, 4)], rules: { ...sums().rules, holidayPot: rule(30, 20, 9, [50, 44]), collectRentInJail: rule(30, 10, 20, [50, 44]) } });
    expect(shown.match(/Too few games in this time/g)).toHaveLength(2);
    expect(shown).toContain("Holiday pot 50 min too few");
    expect(shown).toContain("Collect rent in jail 50 min 44 min");
  });

  it("counts the winners' sets by their names", () => {
    expect(fair({ sets: { lightBlue: 3, orange: 5 } })).toMatch(/Brown 0 Light blue 3 Pink 0 Orange 5/);
  });
});

describe("What stands out", () => {
  const visits = (now: Partial<VisitSums>) => ({ now: { country: {}, page: {}, via: {}, hour: {}, way: {}, ...now } }) as VisitsAnswer;
  const found = (games: GamesAnswer, seen = visits({}), days = 30) => findingsOf(seen, games, days).map(({ says }) => says);

  it("is nothing for too few visits and games", () => {
    expect(found(answer())).toEqual([]);
    expect(text(renderToStaticMarkup(<StandsOut findings={[]} />))).toContain("Nothing yet");
  });

  it("names the busiest hour from 50 games on, and not for a single day", () => {
    const busy = (games: number, at = 5) => answer({ games, hours: { "0/21": at, "3/10": 4 } });
    expect(found(busy(50))).toEqual(["Most games start on Sundays from 21:00, in your time. Good for a playtest, bad for a new version."]);
    expect(found(busy(49))).toEqual([]);
    expect(found(busy(50, 4))).toEqual([]);
    expect(found(busy(50), undefined, 1)).toEqual([]);
  });

  it("names where most people stop, and how many come by an invite", () => {
    const way = { "phone/0": 40, "phone/1": 50, "phone/3": 60 };
    expect(found(answer(), visits({ way, page: { home: 70, invite: 30 } }))).toEqual(["45% of those who go into a room don’t play a game that day.", "30% of visits begin with an invite link."]);
    expect(found(answer(), visits({ way: { "phone/0": 49 }, page: { invite: 49 } }))).toEqual([]);
    expect(found(answer(), visits({ page: { home: 81, invite: 19 } }))).toEqual([]);
  });

  it("names rooms that never start, with the main reason if there is one", () => {
    const rooms = (unstarted: Record<string, number>, opened = 20) => answer({}, { rooms: { opened: { public: opened }, unstarted, refused: {} } });
    expect(found(rooms({ "nobody-came": 4, "host-left": 1 }))).toEqual(["25% of rooms close before a game begins. Mostly: nobody else came."]);
    expect(found(rooms({ "nobody-came": 3, "host-left": 3 }))).toEqual(["30% of rooms close before a game begins."]);
    expect(found(rooms({ "nobody-came": 4 }))).toEqual([]);
    expect(found(rooms({ "nobody-came": 10 }, 19))).toEqual([]);
  });

  it("names early leaving, from 20 who left", () => {
    expect(found(answer({ removalRounds: [8, 6, 6, 0] }))).toEqual(["40% of the players who leave a game do so in its first three rounds."]);
    expect(found(answer({ removalRounds: [7, 7, 6, 0] }))).toEqual([]);
    expect(found(answer({ removalRounds: [19, 0, 0, 0] }))).toEqual([]);
  });

  it("calls something unfair only when chance hardly makes it", () => {
    expect(isUnfair({ won: 20, fair: 9 })).toBe(false);
    expect(isUnfair({ won: 16, fair: 10 })).toBe(false);
    expect(isUnfair({ won: 17, fair: 10 })).toBe(true);
    expect(isUnfair({ won: 3, fair: 10 })).toBe(true);
    // Sure, but too small to matter.
    expect(isUnfair({ won: 1200, fair: 1000 })).toBe(false);
    expect(found(answer({ sides: { people: { won: 0, fair: 0 }, bots: { won: 60, fair: 100 } }, seats: [{ won: 140, fair: 100 }] }))).toEqual([
      "Bots win 60% of their fair share of games with people.", "Whoever begins wins 140% of their fair share.",
    ]);
  });

  it("names the rule that changes the length most, by 5 minutes or more", () => {
    const rules = { ...sums().rules, holidayPot: rule(30, 10, 10, [52, 45]), auctions: rule(30, 10, 10, [40, 49]), collectRentInJail: rule(30, 10, 9, [90, 10]) };
    expect(found(answer({ rules }))).toEqual(["Games with “Auctions” take 9 minutes less than those without."]);
    expect(found(answer({ rules: { ...sums().rules, holidayPot: rule(30, 10, 10, [49, 45]) } }))).toEqual([]);
  });

  it("shows no more than fit", () => {
    const all = answer(
      { games: 90, hours: { "0/21": 50 }, removalRounds: [20, 0, 0, 0], sides: { people: { won: 0, fair: 0 }, bots: { won: 60, fair: 100 } }, seats: [{ won: 140, fair: 100 }] },
      { rooms: { opened: { public: 40 }, unstarted: { "host-left": 30 }, refused: {} } },
    );
    expect(found(all, visits({ way: { "phone/0": 90 }, page: { invite: 90 } }))).toHaveLength(MOST_FINDINGS);
  });
});
