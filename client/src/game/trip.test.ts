import { describe, expect, it } from "vitest";
import { planTrip } from "./trip.js";

describe("planTrip", () => {
  it("walks up to 4 tiles and runs further than that, forwards and back", () => {
    expect([1, 2, 3, 4, -3].map((steps) => planTrip(12, steps).gait)).toEqual(Array(5).fill("walk"));
    expect([5, 6, 12, 35, -5].map((steps) => planTrip(12, steps).gait)).toEqual(Array(5).fill("run"));
  });

  it("stops on every tile of the way, also past Start", () => {
    expect(planTrip(38, 4).stops.map((s) => s.position)).toEqual([39, 0, 1, 2]);
  });

  it("looks where it is going, also round a corner and when sent back", () => {
    expect(planTrip(8, 4).stops.map((s) => s.heading)).toEqual(["left", "left", "up", "up"]);
    expect(planTrip(7, -3).stops.map((s) => s.heading)).toEqual(["right", "right", "right"]);
  });

  it("runs faster on a very long way, so nobody waits long", () => {
    const { stepMs, stops } = planTrip(1, 38);
    expect(stepMs * stops.length).toBeLessThanOrEqual(2400);
  });
});
