import { describe, expect, it } from "vitest";
import { DOUBLE_TAP_ZOOM, MAX_ZOOM, NO_ZOOM, clampZoom, doubleTap, dragBy, isZoomed, pinch, zoomAround, type Size, type Zoom } from "./boardZoom.js";

const board: Size = { width: 300, height: 400 };

/** Where a point of the board (from its middle, at rest) is on the screen under a zoom. */
const screenOf = (zoom: Zoom, point: { x: number; y: number }) => ({ x: zoom.x + point.x * zoom.scale, y: zoom.y + point.y * zoom.scale });

describe("clampZoom", () => {
  it("never zooms out past rest, or in past the most", () => {
    expect(clampZoom({ scale: 0.5, x: 30, y: 30 }, board)).toEqual(NO_ZOOM);
    expect(clampZoom({ scale: 9, x: 0, y: 0 }, board).scale).toBe(MAX_ZOOM);
  });

  it("keeps the board's edges over where they were: it can't be dragged off the screen", () => {
    const z = clampZoom({ scale: 2, x: 500, y: -900 }, board);
    // Zoomed to 2, the board may move by half its size each way.
    expect(z).toEqual({ scale: 2, x: 150, y: -200 });
    const left = z.x - (board.width * z.scale) / 2;
    const top = z.y - (board.height * z.scale) / 2;
    expect(left).toBeLessThanOrEqual(-board.width / 2);
    expect(top).toBeGreaterThanOrEqual(-board.height * 1.5);
  });

  it("at rest is exactly at rest", () => {
    expect(clampZoom({ scale: 1, x: 40, y: 40 }, board)).toEqual(NO_ZOOM);
  });
});

describe("zoomAround", () => {
  it("keeps the spot under the finger where it was", () => {
    const focal = { x: 60, y: -80 };
    const z = zoomAround(NO_ZOOM, board, focal, 2);
    const at = screenOf(z, focal);
    expect(at.x).toBeCloseTo(focal.x);
    expect(at.y).toBeCloseTo(focal.y);
  });

  it("keeps it there again from a zoom already made", () => {
    const first = zoomAround(NO_ZOOM, board, { x: 50, y: 50 }, 1.5);
    const focal = { x: -40, y: 20 };
    const under = { x: (focal.x - first.x) / first.scale, y: (focal.y - first.y) / first.scale };
    const next = zoomAround(first, board, focal, 2.2);
    expect(screenOf(next, under).x).toBeCloseTo(focal.x);
    expect(screenOf(next, under).y).toBeCloseTo(focal.y);
  });

  it("stays within the limits near the corner", () => {
    const z = zoomAround(NO_ZOOM, board, { x: 150, y: 200 }, MAX_ZOOM);
    expect(Math.abs(z.x)).toBeLessThanOrEqual(((MAX_ZOOM - 1) * board.width) / 2);
    expect(Math.abs(z.y)).toBeLessThanOrEqual(((MAX_ZOOM - 1) * board.height) / 2);
  });
});

describe("doubleTap", () => {
  it("zooms in on the spot, and out again from there", () => {
    const zoomed = doubleTap(NO_ZOOM, board, { x: 70, y: 10 });
    expect(zoomed.scale).toBe(DOUBLE_TAP_ZOOM);
    expect(isZoomed(zoomed)).toBe(true);
    expect(doubleTap(zoomed, board, { x: 0, y: 0 })).toEqual(NO_ZOOM);
  });
});

describe("dragBy", () => {
  it("moves a zoomed board, up to its limits, and a board at rest not at all", () => {
    expect(dragBy(NO_ZOOM, board, { x: 50, y: 50 })).toEqual(NO_ZOOM);
    const z = { scale: 2, x: 0, y: 0 };
    expect(dragBy(z, board, { x: 30, y: -20 })).toEqual({ scale: 2, x: 30, y: -20 });
    expect(dragBy(z, board, { x: 900, y: 0 }).x).toBe(150);
  });
});

describe("pinch", () => {
  const from = [{ x: -20, y: 0 }, { x: 20, y: 0 }] as const;

  it("spreading the fingers zooms in, by how far they spread, around where they began", () => {
    const z = pinch(NO_ZOOM, board, from, [{ x: -40, y: 0 }, { x: 40, y: 0 }]);
    expect(z.scale).toBeCloseTo(2);
    expect(screenOf(z, { x: 0, y: 0 }).x).toBeCloseTo(0);
  });

  it("bringing them together zooms out, never past rest", () => {
    const zoomed = { scale: 2, x: 0, y: 0 };
    // 2 x 20/40 is 1 (rest); and 2 x 10/40 would be less than rest, which there is not.
    expect(pinch(zoomed, board, from, [{ x: -10, y: 0 }, { x: 10, y: 0 }]).scale).toBe(1);
    expect(pinch(zoomed, board, from, [{ x: -5, y: 0 }, { x: 5, y: 0 }]).scale).toBe(1);
    expect(pinch(zoomed, board, from, [{ x: -30, y: 0 }, { x: 30, y: 0 }]).scale).toBeCloseTo(3 > MAX_ZOOM ? MAX_ZOOM : 3);
  });

  it("two fingers moving together drag the board", () => {
    const z = pinch({ scale: 2, x: 0, y: 0 }, board, from, [{ x: -10, y: 30 }, { x: 30, y: 30 }]);
    expect(z.scale).toBeCloseTo(2);
    expect(z.x).toBeCloseTo(10);
    expect(z.y).toBeCloseTo(30);
  });

  it("never lets go of the limits, however far the fingers go", () => {
    const z = pinch(NO_ZOOM, board, from, [{ x: -400, y: -900 }, { x: 900, y: 900 }]);
    expect(z.scale).toBe(MAX_ZOOM);
    expect(Math.abs(z.x)).toBeLessThanOrEqual(((MAX_ZOOM - 1) * board.width) / 2);
    expect(Math.abs(z.y)).toBeLessThanOrEqual(((MAX_ZOOM - 1) * board.height) / 2);
  });

  it("two fingers on the same spot do nothing (no division by nothing)", () => {
    expect(pinch(NO_ZOOM, board, [{ x: 5, y: 5 }, { x: 5, y: 5 }], [{ x: 50, y: 5 }, { x: 5, y: 50 }])).toEqual(NO_ZOOM);
  });
});
