import { describe, expect, it } from "vitest";
import { BOARD, JAIL_INDEX, THEMES } from "@game/shared";
import { jailerTrip, poseAt, standsOn } from "./jailer.js";
import { FETCH_PACE, VAN_STEP_MS, vanRoute, vanTrip } from "./policeVan.js";
import { SOUNDS } from "./sounds.js";
import { jailerSounds } from "./sound.js";

const PACE = FETCH_PACE.kingdom;
/** Go to Jail, and every tile with a card: where a player can be fetched. */
const PICKUPS = BOARD.filter((tile) => tile.type === "goToJail" || tile.type === "chance" || tile.type === "chest").map((tile) => tile.index);
const total = (steps: readonly { ms: number }[]) => steps.reduce((sum, step) => sum + step.ms, 0);

describe.each(PICKUPS)("the jailer's trip to tile %i", (pickup) => {
  const van = vanTrip(pickup, "ann", PACE);
  const trip = jailerTrip(van);
  const route = vanRoute(pickup);

  it("takes as long as the van's, and the player is his from the same moment", () => {
    expect(trip.ms).toBe(total(van));
    expect(trip.shackles).toBe(total(van.slice(0, van.findIndex((step) => step.carrying !== null))));
  });

  it("is hop after hop from the Dungeon to beside the player, and home", () => {
    expect(trip.hops[0]!.from).toEqual(standsOn(JAIL_INDEX));
    trip.hops.slice(1).forEach((hop, i) => {
      expect(hop.from).toEqual(trip.hops[i]!.to);
      expect(hop.start).toBeGreaterThanOrEqual(trip.hops[i]!.end);
    });
    expect(trip.hops.at(-1)!.to).toEqual(standsOn(JAIL_INDEX));
    const waits = poseAt(trip.hops, trip.shackles);
    const player = poseAt(trip.prisoner, trip.shackles);
    // Side by side, so that he never hides the piece, whichever way he came.
    expect(Math.abs(waits.x - player.x)).toBeGreaterThan(4);
    expect(Math.hypot(waits.x - player.x, waits.y - player.y)).toBeLessThan(9);
    // The hand with the chain is on the piece's side.
    expect(player.x > waits.x).toBe(!waits.right);
  });

  it("lands on every corner it passes, and on the tile the van is on as he comes down", () => {
    const at = trip.hops.map((hop) => JSON.stringify(hop.to));
    for (const corner of [0, 20, 30]) {
      const passes = [...route.out.slice(0, -1), ...route.back].filter((stop) => stop.position === corner).length;
      expect(at.filter((to) => to === JSON.stringify(standsOn(corner)))).toHaveLength(passes);
    }
    let time = 0;
    const vanAt = new Map(van.map((step) => [(time += step.ms) - step.ms, step.position]));
    for (const hop of trip.hops) {
      const tile = vanAt.get(hop.end)!;
      expect(tile).toBeDefined();
      if (tile !== pickup) expect(hop.to).toEqual(standsOn(tile));
    }
  });

  it("is heavy: no hop is quicker than a tile of the van's, and none longer than two tiles", () => {
    for (const { start, end } of trip.hops) expect([PACE.stepMs, 2 * PACE.stepMs]).toContain(end - start);
  });

  it("brings the prisoner behind him the same way, into the Dungeon before the gate shuts", () => {
    const [stands, tile] = [poseAt(trip.prisoner, trip.shackles), standsOn(pickup)];
    expect(Math.abs(stands.x - tile.x)).toBeLessThan(3);
    expect(stands.y).toBe(tile.y);
    trip.prisoner.slice(1).forEach((hop, i) => expect(hop.from).toEqual(trip.prisoner[i]!.to));
    const last = poseAt(trip.prisoner, trip.ms);
    expect([last.x, last.y, last.lift]).toEqual([expect.closeTo(standsOn(JAIL_INDEX).x), expect.closeTo(standsOn(JAIL_INDEX).y), 0]);
    for (let at = trip.shackles; at < trip.ms; at += 10) {
      const [jailer, prisoner] = [poseAt(trip.hops, at), poseAt(trip.prisoner, at)];
      // Never on top of each other on the way, until they are home.
      if (at < trip.ms - 3 * PACE.stepMs) expect(Math.hypot(jailer.x - prisoner.x, jailer.y - prisoner.y), `at ${at}`).toBeGreaterThan(2);
    }
  });
});

describe("the way he faces", () => {
  const trip = jailerTrip(vanTrip(30, "ann", PACE));

  it("is the way he goes, and towards the Dungeon again once the shackles close, with the chain on the prisoner's side", () => {
    expect(poseAt(trip.hops, trip.shackles - 1).right).toBe(true);
    expect(poseAt(trip.hops, trip.shackles).right).toBe(false);
    expect(poseAt(trip.hops, trip.ms).right).toBe(false);
  });

  it("he leaves the ground in the middle of a hop only", () => {
    const { start, end } = trip.hops[0]!;
    expect(poseAt(trip.hops, start).lift).toBeCloseTo(0);
    expect(poseAt(trip.hops, (start + end) / 2).lift).toBeGreaterThan(0.8);
    expect(poseAt(trip.hops, end).lift).toBeCloseTo(0);
  });
});

describe("what is heard of him", () => {
  const trip = jailerTrip(vanTrip(30, "ann", PACE));

  it("is a step at every landing, chains only on the way back, the shackles once, and a bell all the way", () => {
    const heard = jailerSounds(trip, false);
    const times = (name: string) => heard.filter((sound) => sound.name === name).map((sound) => sound.at);
    expect(times("tramp")).toEqual(trip.hops.map((hop) => hop.end));
    expect(times("shackles")).toEqual([trip.shackles]);
    expect(Math.min(...times("chains"))).toBeGreaterThan(trip.shackles);
    expect(times("toll").length).toBeGreaterThan(2);
    for (const { name, at } of heard) {
      expect(SOUNDS[name]).toBeDefined();
      expect(at).toBeLessThanOrEqual(trip.ms);
    }
  });

  it("is only the shackles and the bell where nothing moves", () => {
    expect(new Set(jailerSounds(trip, true).map((sound) => sound.name))).toEqual(new Set(["shackles", "toll"]));
  });
});

it("the van drives as before in the other themes, and slower in Crownmere, on every screen", () => {
  for (const { id } of THEMES) {
    const first = vanTrip(30, "ann", FETCH_PACE[id])[0]!.ms;
    if (id === "kingdom") expect(first).toBeGreaterThan(VAN_STEP_MS);
    else expect(first).toBe(VAN_STEP_MS);
  }
});
