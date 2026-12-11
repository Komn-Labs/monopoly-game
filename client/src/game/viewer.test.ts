import { describe, expect, it } from "vitest";
import { emptySide, type TradeOffer } from "@game/shared";
import { NOBODY, actsAs, offersToAnswer } from "./viewer.js";

const offer = (id: number, from: string, to: string): TradeOffer => ({ id, from, to, give: emptySide(), get: emptySide() });

describe("which player a screen plays", () => {
  it("on one screen acts for every player", () => {
    expect(actsAs(null, "a")).toBe(true);
    expect(actsAs(null, "b")).toBe(true);
  });

  it("online acts only for its own seat", () => {
    expect(actsAs("a", "a")).toBe(true);
    expect(actsAs("a", "b")).toBe(false);
  });

  it("acts for nobody when there is no player", () => {
    expect(actsAs(null, undefined)).toBe(false);
    expect(actsAs("a", null)).toBe(false);
  });

  it("answers only the offers made to its player", () => {
    const offers = [offer(1, "a", "b"), offer(2, "b", "a"), offer(3, "c", "b")];
    expect(offersToAnswer(null, offers).map((o) => o.id)).toEqual([1, 2, 3]);
    expect(offersToAnswer("b", offers).map((o) => o.id)).toEqual([1, 3]);
    expect(offersToAnswer("a", offers).map((o) => o.id)).toEqual([2]);
  });
});

describe("a watcher (NOBODY)", () => {
  it("acts for no player", () => {
    for (const id of ["a", "b", "p1", null, undefined]) expect(actsAs(NOBODY, id)).toBe(false);
  });

  it("has no offers to answer", () => {
    expect(offersToAnswer(NOBODY, [offer(1, "a", "b")])).toEqual([]);
  });
});
