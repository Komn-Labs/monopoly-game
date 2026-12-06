import { describe, expect, it } from "vitest";
import { advance, diceTotal, isDoubles, rollDice } from "./index.js";

describe("rollDice", () => {
  it("maps the random range onto 1–6", () => {
    expect(rollDice(() => 0)).toEqual([1, 1]);
    expect(rollDice(() => 0.9999)).toEqual([6, 6]);
  });

  it("always rolls values from 1 to 6", () => {
    for (let i = 0; i < 1000; i++) {
      for (const die of rollDice()) {
        expect(die).toBeGreaterThanOrEqual(1);
        expect(die).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe("dice helpers", () => {
  it("detects doubles and totals", () => {
    expect(isDoubles([3, 3])).toBe(true);
    expect(isDoubles([3, 4])).toBe(false);
    expect(diceTotal([3, 4])).toBe(7);
  });
});

describe("advance", () => {
  it("moves forward without passing Start", () => {
    expect(advance(5, 7)).toEqual({ position: 12, passedStart: false });
  });

  it("wraps round and reports passing Start", () => {
    expect(advance(36, 7)).toEqual({ position: 3, passedStart: true });
  });

  it("counts landing exactly on Start as passing it", () => {
    expect(advance(35, 5)).toEqual({ position: 0, passedStart: true });
  });
});
