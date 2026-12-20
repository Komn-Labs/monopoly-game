import { describe, expect, it } from "vitest";
import { planTrip } from "./trip.js";

const motions = (from: number, steps: number) => planTrip(from, steps).map((leg) => leg.motion);
const stops = (from: number, steps: number) => planTrip(from, steps).map((leg) => leg.position);

describe("planTrip", () => {
  it("stands up, then walks up to 4 tiles and runs further than that, forwards and back", () => {
    for (const steps of [1, 2, 3, 4, -3]) expect(motions(25, steps)).toEqual(["stand", ...Array(Math.abs(steps)).fill("walk")]);
    expect(motions(21, 5)).toEqual(["stand", "run", "run", "run", "run", "run"]);
    expect(motions(29, -5)).toEqual(["stand", "run", "run", "run", "run", "run"]);
    expect(planTrip(5, 0)).toEqual([]);
  });

  it("goes up the left side seen from behind, and down the right side seen from the front", () => {
    expect(motions(12, 3)).toEqual(["standUp", "walkUp", "walkUp", "walkUp"]);
    expect(motions(32, 3)).toEqual(["standDown", "walkDown", "walkDown", "walkDown"]);
    // Sent back, it goes down the left side.
    expect(motions(17, -3)).toEqual(["standDown", "walkDown", "walkDown", "walkDown"]);
  });

  it("turns on every corner, going straight on to the tile after it", () => {
    expect(motions(8, 4)).toEqual(["stand", "walk", "walkIntoUp", "walkUp"]);
    expect(stops(8, 4)).toEqual([8, 9, 11, 12]);
    expect(motions(18, 4)).toEqual(["standUp", "walkUp", "walkOutOfUp", "walk"]);
    expect(motions(28, 4)).toEqual(["stand", "walk", "walkIntoDown", "walkDown"]);
    expect(motions(38, 4)).toEqual(["standDown", "walkDown", "walkOutOfDown", "walk"]);
    expect(stops(38, 4)).toEqual([38, 39, 1, 2]);
    expect(motions(6, 6)).toEqual(["stand", "run", "run", "run", "runIntoUp", "runUp"]);
  });

  it("doesn't turn on a corner it stops on, or starts from", () => {
    expect(motions(8, 2)).toEqual(["stand", "walk", "walk"]);
    expect(motions(10, 2)).toEqual(["standUp", "walkUp", "walkUp"]);
  });

  it("turns its pictures over to go left, and to take a corner the other way", () => {
    const mirrored = (from: number, steps: number) => planTrip(from, steps).map((leg) => leg.mirrored);
    // Standing up for a side it turns from the way it sat (null).
    expect(mirrored(8, 4)).toEqual([true, true, false, false]);
    expect(mirrored(18, 4)).toEqual([null, false, false, false]);
    expect(mirrored(28, 4)).toEqual([false, false, false, false]);
    expect(mirrored(38, 4)).toEqual([null, false, false, true]);
    // Back from the left side to the bottom: down, then right.
    expect(motions(12, -3)).toEqual(["standDown", "walkDown", "walkOutOfDown"]);
    expect(mirrored(12, -3)).toEqual([null, false, true]);
  });

  it("ends on the right tile from everywhere, and nobody waits long", () => {
    for (let from = 0; from < 40; from++) {
      for (let steps = 1; steps < 40; steps++) {
        const legs = planTrip(from, steps);
        expect(legs.at(-1)!.position).toBe((from + steps) % 40);
        expect(legs.reduce((sum, leg) => sum + leg.ms, 0)).toBeLessThanOrEqual(3000);
      }
    }
  });
});
