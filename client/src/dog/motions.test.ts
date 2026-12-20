import { describe, expect, it } from "vitest";
import { IDLE_MOTIONS, IDLE_WAIT_MS, MOTIONS, nextIdle, type IdleMotion } from "./motions.js";

describe("MOTIONS", () => {
  it("gives every motion its own row of the sheet", () => {
    const rows = Object.values(MOTIONS).map((m) => m.row);
    expect(rows.sort((a, b) => a - b)).toEqual(rows.map((_, i) => i));
  });
});

describe("nextIdle", () => {
  it("never does the same thing twice in a row, and can do all the others", () => {
    for (const last of IDLE_MOTIONS) {
      const picked = new Set([0, 0.3, 0.6, 0.999].map((value) => nextIdle(last, () => value).motion));
      expect([...picked].sort()).toEqual(IDLE_MOTIONS.filter((m) => m !== last).sort());
    }
    expect(new Set([0, 0.5, 0.999].map((value) => nextIdle(null, () => value).motion))).toEqual(new Set<IdleMotion>(IDLE_MOTIONS));
  });

  it("waits a different time each go, within the limits", () => {
    expect(nextIdle(null, () => 0).waitMs).toBe(IDLE_WAIT_MS.min);
    expect(nextIdle(null, () => 0.999).waitMs).toBeGreaterThan(nextIdle(null, () => 0.2).waitMs);
    expect(nextIdle(null, () => 0.999).waitMs).toBeLessThanOrEqual(IDLE_WAIT_MS.max);
  });
});
