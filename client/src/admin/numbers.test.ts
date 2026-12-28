/** The admin page's sums. */
import { describe, expect, it } from "vitest";
import { changeOf, comparable, countriesOf, dayBefore, dayName, devicesOf, hoursOf, lengthWords, percent, signed, spansOf, stepsOf, untilHour } from "./numbers.js";

const TODAY = "2027-03-02";
const visits = (day: string, count: number) => ({ day, visits: count });
const read = [(day: { visits: number }) => day.visits];

describe("the days of a period", () => {
  it("are all there, with 0 where nobody came and nothing where nobody was counted", () => {
    const days = [visits("2027-02-26", 4), visits("2027-02-28", 5), visits(TODAY, 2)];
    const spans = spansOf(days, 7, TODAY, "2027-02-26", read);
    expect(spans.map(({ name }) => name)).toEqual(["24 Feb", "25 Feb", "26 Feb", "27 Feb", "28 Feb", "1 Mar", "2 Mar, so far"]);
    expect(spans.map(({ values }) => values[0])).toEqual([null, null, 4, 0, 5, 0, 2]);
    expect(spans.every(({ before }) => before === null)).toBe(true);
    expect(spans.map(({ running }) => running === true)).toEqual([false, false, false, false, false, false, true]);
  });

  it("have the same day of the period before beside them, all series together", () => {
    const days = [{ day: "2027-02-20", won: 2, lost: 1 }, { day: "2027-02-27", won: 3, lost: 4 }];
    const spans = spansOf(days, 7, TODAY, "2027-02-19", [(day) => day.won, (day) => day.lost]);
    expect(spans[3]).toEqual({ name: "27 Feb", short: "27 Feb", values: [3, 4], before: 3 });
    expect(spans.map(({ before }) => before)).toEqual([null, null, 0, 3, 0, 0, 0]);
  });

  it.each([1, 7, 30, 90, 365])("of %i days are each counted once, in groups of much the same length", (period) => {
    const days = Array.from({ length: 2 * period }, (_, ago) => visits(dayBefore(TODAY, ago), 1));
    const spans = spansOf(days, period, TODAY, "2020-01-01", read);
    const lengths = spans.map(({ values }) => values[0]!);
    expect(lengths.reduce((a, b) => a + b)).toBe(period);
    expect(spans.reduce((sum, { before }) => sum + before!, 0)).toBe(period);
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(1.2);
    expect(spans.length).toBeLessThanOrEqual(30);
    expect(spans.at(-1)!.name).toContain("2 Mar, so far");
  });

  it("know their names over a change of month and year", () => {
    expect([dayBefore("2027-03-01", 1), dayBefore("2028-03-01", 1), dayBefore("2027-01-01", 1)]).toEqual(["2027-02-28", "2028-02-29", "2026-12-31"]);
    expect(dayName("2027-01-03")).toBe("3 Jan");
  });
});

describe("today", () => {
  it("is shown by the hour, the hours to come not at all, beside the whole of yesterday", () => {
    const spans = hoursOf({ "00": 2, "02": 1 }, { "00": 1, "23": 9 }, 2);
    expect(spans).toHaveLength(24);
    expect(spans.slice(0, 4).map(({ values }) => values[0])).toEqual([2, 0, 1, null]);
    expect([spans[0]!.before, spans[1]!.before, spans[23]!.before]).toEqual([1, 0, 9]);
    expect([spans[1]!.running, spans[2]!.running, spans[2]!.name]).toEqual([undefined, true, "02:00 to 02:59 UTC, so far"]);
    expect(hoursOf({}, null, 5)[3]!.before).toBeNull();
  });

  it("is compared with yesterday until the last full hour", () => {
    expect(untilHour({ "00": 2, "09": 3, "10": 5 }, 10)).toBe(5);
    expect(untilHour({ "00": 2 }, 0)).toBe(0);
  });
});

describe("comparing", () => {
  it("needs the whole period before", () => {
    expect(comparable("2027-02-17", TODAY, 7)).toBe(true);
    expect(comparable("2027-02-18", TODAY, 7)).toBe(false);
    expect(comparable("2027-03-01", TODAY, 1)).toBe(true);
    expect(comparable(TODAY, TODAY, 1)).toBe(false);
    expect(comparable(null, TODAY, 1)).toBe(false);
  });

  it("says a change in words, and nothing beside a zero", () => {
    expect(changeOf(12, 10)).toEqual({ words: "+20%", up: true });
    expect(changeOf(5, 10)).toEqual({ words: "−50%", up: false });
    expect(changeOf(0, 10)).toEqual({ words: "−100%", up: false });
    expect(changeOf(10, 0)).toBeNull();
    expect(signed(-3, " points")).toBe("−3 points");
  });
});

describe("a visitor's way", () => {
  const way = { "phone/0": 5, "phone/2": 3, "computer/4": 1, "unknown/1": 2 };

  it("counts whoever came further among those who came that far", () => {
    expect(stepsOf(way)).toEqual([11, 6, 4, 1, 1]);
    expect(stepsOf(way, "phone")).toEqual([8, 3, 3, 0, 0]);
    expect(stepsOf(way, "tablet")).toEqual([0, 0, 0, 0, 0]);
  });

  it("says what they came with", () => {
    expect(devicesOf(way)).toEqual({ phone: 8, computer: 1, unknown: 2 });
  });
});

it("puts the countries with the most visits first, and leaves none out that only played", () => {
  expect(countriesOf({ DE: 2, LK: 9, "??": 2 }, { FR: 1, LK: 3, DE: 4 })).toEqual(["LK", "DE", "??", "FR"]);
});

it("says lengths and parts in whole numbers, and no part of nothing", () => {
  expect([20, 60, 3570, 3600, 7500].map(lengthWords)).toEqual(["under 1 min", "1 min", "1 h 0 min", "1 h 0 min", "2 h 5 min"]);
  expect([percent(1, 3), percent(0, 0)]).toEqual([33, 0]);
});
