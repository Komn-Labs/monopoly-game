import { describe, expect, it } from "vitest";
import { planTrip } from "../dog/trip.js";
import { TURN_MS } from "./motions.js";
import { MAX_WALK_MS, SIDE_TILE_MS, TILE_MS, planStrides, restingHeading } from "./trip.js";

const motions = (from: number, steps: number) => planStrides(from, steps).map((stride) => stride.motion);
const stops = (from: number, steps: number) => planStrides(from, steps).map((stride) => stride.position);
const total = (legs: readonly { ms: number }[]) => legs.reduce((sum, leg) => sum + leg.ms, 0);

describe("planStrides", () => {
  it("stands facing the way play goes from his tile, so he sets off at once; he never runs", () => {
    expect([0, 3, 10, 12, 20, 23, 30, 32].map(restingHeading)).toEqual(["left", "left", "up", "up", "right", "right", "down", "down"]);
    expect(motions(3, 3)).toEqual(["walk-left", "walk-left", "walk-left"]);
    expect(motions(23, 6)).toEqual(Array(6).fill("walk-right"));
    expect(motions(32, 3)).toEqual(["walk-down", "walk-down", "walk-down"]);
    expect(motions(12, 3)).toEqual(["walk-up", "walk-up", "walk-up"]);
    expect(planStrides(5, 0)).toEqual([]);
  });

  it("sent back, turns round first", () => {
    // Along the bottom he faces left: round through facing us, to the right.
    expect(motions(5, -3)).toEqual(["turn-left-down", "turn-down-right", "walk-right", "walk-right", "walk-right"]);
    expect(motions(17, -3)).toEqual(["turn-up-right", "turn-right-down", "walk-down", "walk-down", "walk-down"]);
  });

  it("turns on every corner as he goes over it, on to the tile after it", () => {
    expect(motions(8, 4)).toEqual(["walk-left", "turn-left-up", "walk-up"]);
    expect(stops(8, 4)).toEqual([9, 11, 12]);
    expect(motions(18, 4)).toEqual(["walk-up", "turn-up-right", "walk-right"]);
    expect(motions(28, 4)).toEqual(["walk-right", "turn-right-down", "walk-down"]);
    expect(motions(38, 4)).toEqual(["walk-down", "turn-down-left", "walk-left"]);
    expect(stops(38, 4)).toEqual([39, 1, 2]);
    // Back round Go.
    expect(motions(1, -3)).toEqual(["turn-left-down", "turn-down-right", "turn-right-up", "walk-up"]);
    const corner = planStrides(8, 4)[1]!;
    // Over the last tile of the row and the first of the side.
    expect(corner).toMatchObject({ corner: "rowToSide", ms: TILE_MS + SIDE_TILE_MS });
    expect(planStrides(18, 4)[1]).toMatchObject({ corner: "sideToRow" });
  });

  it("goes slower up and down the sides than along the rows, still a step a tile", () => {
    expect(SIDE_TILE_MS).toBe(450);
    for (const from of [12, 32, 17]) {
      for (const stride of planStrides(from, from === 17 ? -3 : 3).filter((s) => s.motion.startsWith("walk-"))) {
        expect(stride).toMatchObject({ ms: SIDE_TILE_MS, walkMs: 2 * SIDE_TILE_MS });
      }
    }
    for (const stride of planStrides(3, 3).filter((s) => s.motion.startsWith("walk-"))) expect(stride).toMatchObject({ ms: TILE_MS, walkMs: 2 * TILE_MS });
  });

  it("starts each tile with a foot coming down, one foot then the other, and the first foot again after a corner", () => {
    const feet = (from: number, steps: number) => planStrides(from, steps).filter((s) => s.motion.startsWith("walk-")).map((s) => s.firstFrame);
    expect(feet(2, 5)).toEqual([0, 4, 0, 4, 0]);
    // 7 to 13: two tiles, the corner over 10 and 11, then two tiles up the side.
    expect(feet(7, 6)).toEqual([0, 4, 0, 4]);
  });

  it("takes twice as long over a step onto or off the Jail tile, where a visitor stands in the far corner", () => {
    expect(planStrides(8, 2).map((s) => s.ms)).toEqual([TILE_MS, 2 * TILE_MS]);
    expect(planStrides(10, -2).filter((s) => s.motion.startsWith("walk-")).map((s) => s.ms)).toEqual([2 * TILE_MS, TILE_MS]);
  });

  it("each motion starts facing the way the one before ended", () => {
    for (let from = 0; from < 40; from++) {
      for (const steps of [1, 4, 7, 12, -3]) {
        let facing: string = restingHeading(from);
        for (const { motion, heading } of planStrides(from, steps)) {
          const [kind, ...ways] = motion.split("-");
          expect(ways[0]).toBe(facing);
          expect(kind === "walk" ? ways[0] : ways[1]).toBe(heading);
          facing = heading;
        }
      }
    }
  });

  it("is slower than the dog, takes a step a tile, and ends on the right tile from everywhere", () => {
    expect(total(planStrides(21, 7))).toBeGreaterThan(1.5 * total(planTrip(21, 7)));
    expect(TILE_MS).toBe(360);
    for (const stride of planStrides(21, 7)) expect(stride.walkMs).toBe(2 * TILE_MS);
    for (let from = 0; from < 40; from++) {
      for (let steps = 1; steps < 40; steps++) {
        const strides = planStrides(from, steps);
        expect(strides.at(-1)!.position).toBe((from + steps) % 40);
        // A long trip goes faster: at most 3.6 s of walking, and two turns on the spot.
        expect(total(strides)).toBeLessThanOrEqual(MAX_WALK_MS + 2 * TURN_MS);
      }
    }
  });
});
