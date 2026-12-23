import { describe, expect, it } from "vitest";
import { nextIdle, standing, stripOf, turnsBetween, type FourWayMotion } from "../fourWays/cast.js";
import { planStrides as planStridesOf, type Stride } from "../fourWays/trip.js";
import { planTrip } from "../dog/trip.js";
import { VESPER } from "./cast.js";

const WAYS = ["down", "right", "up", "left"] as const;
const planStrides = (from: number, steps: number) => planStridesOf(VESPER, from, steps);
const motions = (from: number, steps: number) => planStrides(from, steps).map((stride) => stride.motion);
const total = (legs: readonly { ms: number }[]) => legs.reduce((sum, leg) => sum + leg.ms, 0);
const walks = (strides: Stride[]) => strides.filter((s) => s.motion.startsWith("walk-") && !s.corner);

describe("Vesper's pictures", () => {
  it("gives every walk and every quarter turn its own row of walk.webp: her walks, then her turns in her pack's order", () => {
    const rows = WAYS.map((way) => stripOf(VESPER, `walk-${way}`).row);
    for (const from of WAYS) for (const to of WAYS) if (from !== to && turnsBetween(from, to).length === 1) rows.push(stripOf(VESPER, `turn-${from}-${to}` as FourWayMotion).row);
    expect(rows.sort((a, b) => a - b)).toEqual(Array.from({ length: VESPER.sheets.walk.rows }, (_, i) => i));
    // A walk is 20 frames, a turn 8 (the first 8 columns of its row).
    expect(stripOf(VESPER, "walk-down")).toEqual({ sheet: "walk", row: 0, frames: 20 });
    expect(stripOf(VESPER, "turn-right-down")).toEqual({ sheet: "walk", row: 4, frames: 8 });
    expect(stripOf(VESPER, "turn-up-left")).toEqual({ sheet: "walk", row: 11, frames: 8 });
  });

  it("breathes whenever she stands facing us, but not with reduced motion, nor facing another way", () => {
    expect(standing("down", VESPER)).toBe("breathe");
    expect(stripOf(VESPER, "breathe")).toEqual({ sheet: "idle", row: 5, frames: 40 });
    expect(VESPER.breath!.ms).toBe(3200);
    expect(standing("down", VESPER, true)).toBe("still");
    expect(standing("left", VESPER)).toBe("stand-left");
    expect(stripOf(VESPER, "still")).toEqual({ sheet: "idle", row: 0, frames: 1 });
  });

  it("does one of five things now and then, each from its own row of 40 frames, never the same twice in a row", () => {
    expect(VESPER.idleMotions.map((motion) => stripOf(VESPER, motion))).toEqual(VESPER.idleMotions.map((_, row) => ({ sheet: "idle", row, frames: 40 })));
    expect(VESPER.idleMotions).toHaveLength(5);
    // Her breathing is the row after them, the last.
    expect(VESPER.breath!.row).toBe(VESPER.idleMotions.length);
    expect(VESPER.sheets.idle).toEqual({ columns: 40, rows: 6 });
    for (const last of VESPER.idleMotions) {
      const picked = new Set([0, 0.25, 0.5, 0.75, 0.999].map((value) => nextIdle(VESPER, last, () => value).motion));
      expect([...picked].sort()).toEqual(VESPER.idleMotions.filter((m) => m !== last).sort());
    }
    expect(nextIdle(VESPER, null, () => 0).waitMs).toBe(VESPER.idleWaitMs.min);
  });
});

describe("Vesper's way", () => {
  it("turns on the spot to her way before she sets off, as Vaultor does, and walks a step a tile", () => {
    expect(motions(3, 3)).toEqual(["turn-down-left", "walk-left", "walk-left", "walk-left"]);
    expect(motions(32, 2)).toEqual(["walk-down", "walk-down"]);
    for (const stride of walks(planStrides(3, 3))) expect(stride).toMatchObject({ ms: VESPER.tileMs, walkMs: 2 * VESPER.tileMs });
    for (const stride of walks(planStrides(12, 3))) expect(stride).toMatchObject({ ms: VESPER.sideTileMs, walkMs: 2 * VESPER.sideTileMs });
  });

  it("is stately: slower than the dog, quicker than Vaultor", () => {
    expect(total(planStrides(21, 7))).toBeGreaterThan(total(planTrip(21, 7)));
    expect(VESPER.tileMs).toBe(320);
  });

  it("takes a corner in stride, as her pack says: her walk to frame 17, the turn, her new walk from frame 2, along one curve", () => {
    const strides = planStrides(7, 6);
    expect(strides.map((s) => s.motion)).toEqual(["turn-down-left", "walk-left", "walk-left", "walk-left", "turn-left-up", "walk-up", "walk-up", "walk-up"]);
    const corner = strides.slice(3, 6);
    // All three to the tile after the corner, along the same curve, which takes as long as they do together.
    expect(corner.map((s) => s.position)).toEqual([11, 11, 11]);
    expect(new Set(corner.map((s) => s.corner))).toEqual(new Set(["rowToSide"]));
    expect(new Set(corner.map((s) => s.legMs))).toEqual(new Set([total(corner)]));
    const [into, turn, out] = corner as [Stride, Stride, Stride];
    // Frames 10 to 17 of the walk along the row, the 8 turn frames at 40 ms, frames 2 to 9 of the walk up the side.
    expect(into).toMatchObject({ firstFrame: 10, ms: 8 * 32, walkMs: 20 * 32, heading: "left" });
    expect(turn).toMatchObject({ ms: 8 * 40, heading: "up" });
    expect(out).toMatchObject({ firstFrame: 2, ms: 8 * 40, walkMs: 20 * 40, heading: "up" });
  });

  it("never skips a frame of her walk: each tile starts where the one before ended, into and out of the corners", () => {
    for (let from = 0; from < 40; from++) {
      for (const steps of [1, 3, 4, 7, 12, 20, -3]) {
        let frame: number | null = null;
        for (const stride of planStrides(from, steps)) {
          if (!stride.motion.startsWith("walk-")) continue;
          if (frame !== null && stride.firstFrame !== 2) expect(stride.firstFrame).toBe(frame % 20);
          // How many frames this stride plays.
          frame = stride.firstFrame + Math.round((stride.ms / stride.walkMs) * 20);
        }
      }
    }
  });

  it("ends on the right tile from everywhere, and a long trip goes faster", () => {
    for (let from = 0; from < 40; from++) {
      for (let steps = 1; steps < 40; steps++) {
        const strides = planStrides(from, steps);
        expect(strides.at(-1)!.position).toBe((from + steps) % 40);
        expect(total(strides)).toBeLessThanOrEqual(VESPER.maxWalkMs + 2 * VESPER.turnMs);
      }
    }
  });
});
