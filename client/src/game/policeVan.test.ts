import { describe, expect, it } from "vitest";
import { JAIL_INDEX, tileNamed } from "@game/shared";
import { DRIVE_FRAMES, TURN_AT, VAN_COLUMNS, VAN_PICKUP_MS, VAN_ROWS, VAN_STEP_MS, VAN_TURN_FRAME_MS, headingBetween, turnFrames, vanRoute, vanTrip, type Heading } from "./policeVan.js";

describe("headingBetween", () => {
  it("faces the way the board goes on each side", () => {
    expect(headingBetween(10, 11)).toBe("up"); // left column, going up
    expect(headingBetween(20, 21)).toBe("right"); // top row
    expect(headingBetween(30, 29)).toBe("left");
    expect(headingBetween(11, 10)).toBe("down");
  });
});

describe("vanRoute", () => {
  const goToJail = tileNamed("Go to Jail");
  const { out, back } = vanRoute(goToJail);

  it("drives from the Jail past Holiday to the Go to Jail tile", () => {
    expect(out.map((s) => s.position)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    expect(out.slice(0, 10).every((s) => s.heading === "up")).toBe(true);
    expect(out.slice(10).every((s) => s.heading === "right")).toBe(true);
  });

  it("comes back the same way and ends at the Jail", () => {
    expect(back.map((s) => s.position)).toEqual([...out.map((s) => s.position)].reverse().slice(1).concat(JAIL_INDEX));
    expect(back.slice(0, 10).every((s) => s.heading === "left")).toBe(true);
    expect(back.slice(10).every((s) => s.heading === "down")).toBe(true);
  });
});

describe("vanRoute for a card", () => {
  it("goes the shorter way round to where the card sent the player to jail", () => {
    const near = vanRoute(7);
    expect(near.out).toEqual([{ position: 9, heading: "right" }, { position: 8, heading: "right" }, { position: 7, heading: "right" }]);
    expect(near.back.map((s) => s.position)).toEqual([8, 9, JAIL_INDEX]);
    expect(near.back.every((s) => s.heading === "left")).toBe(true);

    const far = vanRoute(36);
    expect(far.out.map((s) => s.position)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 39, 38, 37, 36]);
    expect(far.out.slice(10).every((s) => s.heading === "up")).toBe(true);
    expect(vanRoute(22).out.length).toBe(12);
  });

  it("turns to face you at any pickup, and drives every picture from the sheet", () => {
    for (const pickup of [2, 7, 17, 22, 33, 36]) {
      const trip = vanTrip(pickup, "p1");
      const loading = trip.find((s) => s.carrying !== null)!;
      expect(loading.position).toBe(pickup);
      expect(trip[trip.indexOf(loading) - 1]?.picture ?? loading.picture).toMatchObject({ row: VAN_ROWS.turn, frame: TURN_AT.down });
      expect(trip.at(-1)!.position).toBe(JAIL_INDEX);
    }
  });

  it("starts on the Jail, facing the way it drives out", () => {
    for (const pickup of [2, 7, 17, 22, 30, 33, 36]) {
      const trip = vanTrip(pickup, "p1");
      const first = vanRoute(pickup).out[0]!;
      expect(trip[0]).toMatchObject({ position: JAIL_INDEX, picture: { row: VAN_ROWS[first.heading] }, carrying: null });
      expect(trip[1]!.position).toBe(first.position);
    }
  });
});

describe("turnFrames", () => {
  it("goes round the short way, ending on the picture of the new way", () => {
    expect(turnFrames("up", "right")).toEqual([1, 2, 3, 4]);
    expect(turnFrames("right", "down")).toEqual([5, 6, 7, 8]);
    expect(turnFrames("down", "left")).toEqual([9, 10, 11, 12]);
    expect(turnFrames("left", "down")).toEqual([11, 10, 9, 8]);
    expect(turnFrames("right", "up")).toEqual([3, 2, 1, 0]);
  });

  it("turns past the back without a jump", () => {
    expect(turnFrames("left", "up")).toEqual([13, 14, 15, 16]);
    expect(turnFrames("up", "left")).toEqual([15, 14, 13, 12]);
  });
});

describe("vanTrip", () => {
  const goToJail = tileNamed("Go to Jail");
  const holiday = tileNamed("Holiday");
  const trip = vanTrip(goToJail, "p2");
  const turns = (position: number) => trip.filter((s) => s.position === position && s.ms === VAN_TURN_FRAME_MS).map((s) => s.picture.frame);

  it("drives every tile of the route, out and back", () => {
    const { out, back } = vanRoute(goToJail);
    const driving = trip.filter((s) => s.picture.row !== VAN_ROWS.turn && s.ms === VAN_STEP_MS);
    expect(driving.map((s) => s.position)).toEqual([JAIL_INDEX, ...[...out, ...back].map((s) => s.position)]);
    expect(driving.map((s) => s.picture.row)).toEqual([VAN_ROWS[out[0]!.heading], ...[...out, ...back].map((s) => VAN_ROWS[s.heading])]);
    expect(trip.at(-1)).toMatchObject({ position: JAIL_INDEX, picture: { row: VAN_ROWS.down }, carrying: "p2" });
  });

  it("turns at Holiday each way, and to face you to load the player", () => {
    expect(turns(holiday)).toEqual([1, 2, 3, 4, 11, 10, 9, 8]);
    expect(turns(goToJail)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    const loading = trip.filter((s) => s.position === goToJail && s.carrying && s.ms !== VAN_TURN_FRAME_MS);
    expect(loading.reduce((sum, s) => sum + s.ms, 0)).toBe(VAN_PICKUP_MS);
    expect(loading.every((s) => s.picture.row === VAN_ROWS.down || s.picture.frame === TURN_AT.down)).toBe(true);
  });

  it("carries the player only from the pickup on", () => {
    const first = trip.findIndex((s) => s.carrying !== null);
    expect(trip[first - 1]).toMatchObject({ position: goToJail, picture: { row: VAN_ROWS.turn, frame: TURN_AT.down } });
    expect(trip.slice(first).every((s) => s.carrying === "p2")).toBe(true);
  });

  it("only shows pictures that are in the sheet", () => {
    const frames: Record<number, number> = { [VAN_ROWS.turn]: VAN_COLUMNS };
    for (const [heading, count] of Object.entries(DRIVE_FRAMES)) frames[VAN_ROWS[heading as Heading]] = count;
    for (const { picture } of trip) expect(picture.frame).toBeLessThan(frames[picture.row]!);
  });
});
