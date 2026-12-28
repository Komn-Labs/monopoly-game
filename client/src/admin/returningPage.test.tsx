/** The admin page's Coming back: what it says for given sums. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Again, ReturningAnswer } from "../../../server/src/adminApi.js";
import { Returning } from "./ReturningPage.js";

const again = (players: number, ...days: Array<[back: number, due: number]>): Again => {
  const [day1, day7, day30] = [0, 1, 2].map((i) => ({ back: days[i]?.[0] ?? 0, due: days[i]?.[1] ?? 0 }));
  return { players, day1: day1!, day7: day7!, day30: day30! };
};
const ANSWER: ReturningAnswer = {
  today: "2027-03-02",
  since: "2027-01-01",
  days: [{ day: "2027-02-20", fresh: 4, back: 9 }, { day: "2027-02-27", fresh: 5, back: 1 }, { day: "2027-03-02", fresh: 1, back: 3 }],
  active: 8,
  played: 16,
  all: again(40, [12, 39], [6, 30], [1, 8]),
  weeks: [{ week: "2027-03-01", ...again(1) }, { week: "2027-02-22", ...again(5, [2, 5], [0, 1]) }],
  links: [{ link: null, ...again(30, [9, 30]) }, { link: { code: "fb-a-02", place: "facebook", name: "Group A", post: 2 }, ...again(10, [3, 9]) }],
};
const page = (more: Partial<ReturningAnswer> = {}, days = 7) => renderToStaticMarkup(<Returning answer={{ ...ANSWER, ...more }} days={days} />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("Coming back", () => {
  it("shows the shares of those for whom the day is over, and how many that is", () => {
    const shown = page();
    expect(shown).toContain("Different players 8 In this time, each once Back the next day 31% 12 of 39 new players Back on day 7 20% 6 of 30 new players Back on day 30 13% 1 of 8 new players");
    expect(shown).toContain("Week from New Day 1 Day 7 Day 30 1 Mar 1 Not yet Not yet Not yet 22 Feb 5 40% 2 of 5 0% 0 of 1 Not yet");
    expect(shown).toContain("None of your posts 30 30% 9 of 30 Not yet Not yet Group A, post 2 Facebook 10 33% 3 of 9 Not yet Not yet");
  });

  it("adds up the days of the period only, and compares the new ones with those before", () => {
    const shown = page();
    expect(shown).toContain("6 new, and 4 who had played on a day before, each counted once a day.");
    expect(shown).toContain("New players: +50% against the 7 days before");
    expect(page({}, 1)).toContain("1 new, and 3 who had played on a day before, each counted once a day. New players: 1 so far today Returning 3 New 1");
  });

  it("says what part of those who played had agreed, and never more than all", () => {
    expect(page()).toContain("In this time about 63% of those who played had agreed to it, so the real numbers of players are higher.");
    expect(page({ played: 5 })).toContain("about 100% of those");
    expect(page({ played: 0, days: [], active: 0 })).toContain("Nobody has played in this time, so");
  });

  it("warns while there are few, and shows no faults for none", () => {
    expect(page()).not.toContain("so far: read them as a hint");
    const few = page({ days: [], active: 0, played: 0, all: again(2), weeks: [], links: [] });
    expect(few).toContain("They rest on 2 players so far: read them as a hint.");
    expect(few).toContain("Back the next day – Not over yet for anyone");
    expect(few).not.toMatch(/NaN|Infinity|undefined/);
  });
});
