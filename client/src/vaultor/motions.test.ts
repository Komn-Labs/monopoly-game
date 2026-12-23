import { describe, expect, it } from "vitest";
import { nextIdle as nextIdleOf, standing, stripOf as stripOfCast, turnsBetween, type FourWayMotion } from "../fourWays/cast.js";
import { IDLE_MOTIONS, VAULTOR } from "./cast.js";

const stripOf = (motion: FourWayMotion) => stripOfCast(VAULTOR, motion);
const nextIdle = (last: string | null, random?: () => number) => nextIdleOf(VAULTOR, last, random);
const SHEETS = VAULTOR.sheets;
const IDLE_WAIT_MS = VAULTOR.idleWaitMs;

const WAYS = ["down", "right", "up", "left"] as const;

describe("Vaultor's pictures", () => {
  it("gives every walk and every quarter turn its own row of walk.webp, in the pack's order", () => {
    const rows = WAYS.map((way) => stripOf(`walk-${way}`).row);
    for (const from of WAYS) for (const to of WAYS) if (from !== to && turnsBetween(from, to).length === 1) rows.push(stripOf(`turn-${from}-${to}` as FourWayMotion).row);
    expect(rows.sort((a, b) => a - b)).toEqual(Array.from({ length: SHEETS.walk.rows }, (_, i) => i));
    expect(stripOf("walk-down")).toEqual({ sheet: "walk", row: 0, frames: 8 });
    expect(stripOf("turn-left-up")).toEqual({ sheet: "walk", row: 11, frames: 8 });
  });

  it("stands still facing us, and plays each idle motion's 16 frames from its own row of idle.webp", () => {
    expect(stripOf("still")).toEqual({ sheet: "idle", row: 0, frames: 1 });
    // Facing another way, he stands on the first frame of that walk.
    expect(stripOf(standing("up"))).toEqual({ sheet: "walk", row: 2, frames: 1 });
    expect(standing("down")).toBe("still");
    expect(IDLE_MOTIONS.map((motion) => stripOf(motion))).toEqual(IDLE_MOTIONS.map((_, row) => ({ sheet: "idle", row, frames: 16 })));
    expect(IDLE_MOTIONS).toHaveLength(SHEETS.idle.rows);
  });
});

describe("turnsBetween", () => {
  it("turns a quarter at a time: none, one, or two to turn right round", () => {
    expect(turnsBetween("left", "left")).toEqual([]);
    expect(turnsBetween("down", "left")).toEqual(["down-left"]);
    expect(turnsBetween("up", "right")).toEqual(["up-right"]);
    expect(turnsBetween("down", "up")).toEqual(["down-left", "left-up"]);
    expect(turnsBetween("up", "down")).toEqual(["up-right", "right-down"]);
    // Between left and right he faces us on the way.
    expect(turnsBetween("left", "right")).toEqual(["left-down", "down-right"]);
    expect(turnsBetween("right", "left")).toEqual(["right-down", "down-left"]);
  });

  it("each turn starts the way the one before ended", () => {
    for (const from of WAYS) {
      for (const to of WAYS) {
        let facing: string = from;
        for (const turn of turnsBetween(from, to)) {
          const [before, after] = turn.split("-");
          expect(before).toBe(facing);
          facing = after!;
        }
        expect(facing).toBe(to);
      }
    }
  });
});

describe("nextIdle", () => {
  it("never does the same thing twice in a row, and can do all the others", () => {
    for (const last of IDLE_MOTIONS) {
      const picked = new Set([0, 0.2, 0.4, 0.6, 0.999].map((value) => nextIdle(last, () => value).motion));
      expect([...picked].sort()).toEqual(IDLE_MOTIONS.filter((m) => m !== last).sort());
    }
    expect(new Set([0, 0.2, 0.4, 0.6, 0.999].map((value) => nextIdle(null, () => value).motion))).toEqual(new Set<string>(IDLE_MOTIONS));
  });

  it("waits longer than the dog and the cat, within the limits", () => {
    expect(nextIdle(null, () => 0).waitMs).toBe(IDLE_WAIT_MS.min);
    expect(nextIdle(null, () => 0.999).waitMs).toBeLessThanOrEqual(IDLE_WAIT_MS.max);
    expect(IDLE_WAIT_MS.min).toBeGreaterThanOrEqual(5000);
  });
});

describe("a heavy giant", () => {
  it("never hops while he waits", () => {
    expect(IDLE_MOTIONS).not.toContain("happyHop");
    expect(SHEETS.idle.rows).toBe(IDLE_MOTIONS.length);
  });
});
