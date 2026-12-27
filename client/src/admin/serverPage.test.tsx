/** The admin page's Server: what it says for given sums. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LiveAnswer, ServerAnswer, ServerSums } from "../../../server/src/adminApi.js";
import { spansOf } from "./numbers.js";
import { Limits, Server } from "./ServerPage.js";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const sums = (more: Partial<ServerSums> = {}): ServerSums => ({ people: 0, rooms: 0, saved: 0, back: {}, answers: {}, reports: {}, played: 0, disconnected: 0, ...more });
const ANSWER: ServerAnswer = {
  today: "2027-03-02",
  since: "2027-01-01",
  days: [{ day: "2027-02-28", people: 6, rooms: 2 }, { day: "2027-03-02", people: 9, rooms: 3 }],
  now: sums({ people: 9, rooms: 3, saved: 12_345, back: { "0": 6, "1": 2, "3": 1, gone: 1 }, answers: { "0": 10, "1": 25, "4": 5, "7": 10 }, reports: { spam: 2, child: 1 }, played: 40, disconnected: 3 }),
  before: sums({ people: 6 }),
  problems: { crashed: { count: 4, last: "2027-03-01" }, numbers: { count: 1, last: "2027-02-27" } },
  versions: [
    { version: "0a1b2c3d4e5f", first: "2027-02-27", games: 12, over: 10, won: 7, played: 20, disconnected: 1, problems: 0 },
    { version: "f00f00f00f00", first: null, games: 0, over: 0, won: 0, played: 0, disconnected: 0, problems: 5 },
  ],
};
const page = (answer = ANSWER, days = 7, maxRooms: number | null = 100) => renderToStaticMarkup(<Server answer={answer} days={days} maxRooms={maxRooms} running="0a1b2c3d4e5f" />);

describe("Server", () => {
  it("shows the most at once, lost connections among the players, and reports", () => {
    expect(text(page())).toContain(
      "Most people at once 9 +50% against the 7 days before Most rooms at once 3 There is room for 100 Cut off 8% 3 of 40 players lost the connection and were taken out Player reports 3 Read them in Discord",
    );
    const none = text(page({ ...ANSWER, now: sums() }));
    expect(none).toContain("Cut off – 0 of 0 players");
    expect(none).toContain("No reports in this time.");
    expect(text(page(ANSWER, 1))).toContain("+50% against all of yesterday");
  });

  it("names the groups as the server makes them, losing none", () => {
    const shown = text(page());
    expect(shown).toContain("Under 5 s 6 (60%) 5 to 15 s 2 (20%) 15 to 30 s 0 (0%) 30 s or more 1 (10%) Didn’t come back 1 (10%)");
    expect(shown).toContain("Under 50 ms 10 (20%) 50 to 100 ms 25 (50%) 100 to 200 ms 0 (0%) 200 to 400 ms 0 (0%) 400 ms or more 5 (10%) Not known 10 (20%)");
    expect(shown).toContain("A child may be in danger 1 (33%) Spam or adverts 2 (67%)");
  });

  it("lists every problem, also those that didn't happen", () => {
    const shown = text(page());
    expect(shown).toContain("Page crashed Someone online saw “Something went wrong” 4 1 Mar");
    expect(shown).toMatch(/Game stopped by an error [^0-9]* 0 – /);
    expect(shown).toMatch(/Numbers lost .* 1 27 Feb/);
  });

  it("sets the versions side by side and marks the one that runs now", () => {
    const shown = text(page());
    expect(shown).toContain("0a1b2c3 now From 27 Feb 12 70% 5% 0 f00f00f No games in this time 0 – – 5");
    expect(text(page({ ...ANSWER, versions: [] }))).toContain("No online game in this time.");
  });

  it("shows the busiest moment of each day; a day alone has no line", () => {
    expect(text(page())).toContain("The busiest moment of each day Most people at once. The most saved changes in a day: 12,345.");
    expect(text(page(ANSWER, 1))).not.toContain("The busiest moment");
  });

  it("puts days together by the most of them, not by their sum", () => {
    const days = [{ day: "2027-03-01", people: 6, rooms: 0 }, { day: "2027-03-02", people: 9, rooms: 0 }, { day: "2027-02-20", people: 4, rooms: 0 }];
    const spans = spansOf(days, 90, "2027-03-02", "2026-01-01", [(day) => day.people], Math.max);
    expect(spans.at(-1)!.values).toEqual([9]);
    expect(Math.max(...spans.map(({ values }) => values[0]!))).toBe(9);
  });
});

describe("the limits", () => {
  const live = (rooms: number, saved: number, counted: number) => ({ rooms: Array.from({ length: rooms }, () => ({})), maxRooms: 100, saved: { now: saved, most: 80_000 }, counted: { now: counted, most: 10_000 } }) as unknown as LiveAnswer;

  it("are the server's own, with how much of each is used", () => {
    const shown = text(renderToStaticMarkup(<Limits live={live(12, 20_000, 90)} />));
    expect(shown).toContain("Rooms open now 12 of 100 (12%)");
    expect(shown).toContain("Saved changes today 20,000 of 80,000 (25%)");
    expect(shown).toContain("Rows for statistics today 90 of 10,000 (1%)");
  });

  it("turn red from 80%, each on its own", () => {
    const red = (...used: [number, number, number]) => [...renderToStaticMarkup(<Limits live={live(...used)} />).matchAll(/<li( class="admin__bad")?>/g)].map(([, bad]) => Boolean(bad));
    expect(red(79, 63_999, 7_999)).toEqual([false, false, false]);
    expect(red(80, 0, 0)).toEqual([true, false, false]);
    expect(red(0, 64_000, 9_000)).toEqual([false, true, true]);
  });
});
