import { beforeEach, describe, expect, it } from "vitest";
import { BoardGestures, DOUBLE_TAP_MS, LONG_PRESS_MS, type Under } from "./boardGestures.js";
import { DOUBLE_TAP_ZOOM, NO_ZOOM, type Zoom } from "./boardZoom.js";

const EMPTY: Under = { tile: null, control: false };
const TILE: Under = { tile: 19, control: true };
const DICE: Under = { tile: null, control: true };

/** A 300 × 400 board resting around (200, 300), and a clock the test moves. */
let zoom: Zoom;
let shown: number[];
let moving: boolean;
let told: number;
let time: number;
let timers: Map<number, { at: number; run: () => void }>;
let g: BoardGestures;
const wait = (ms: number) => {
  time += ms;
  for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.run();
};
beforeEach(() => {
  zoom = NO_ZOOM;
  shown = [];
  moving = false;
  told = 0;
  time = 1000;
  timers = new Map();
  let next = 0;
  g = new BoardGestures({
    zoom: () => zoom,
    setZoom: (z) => void (zoom = z),
    measure: () => ({ size: { width: 300, height: 400 }, centre: { x: 200, y: 300 } }),
    longPress: (tile) => void shown.push(tile),
    moving: (on) => void (moving = on),
    tapped: () => void told++,
    now: () => time,
    later: (run, ms) => (timers.set(++next, { at: time + ms, run }), next),
    cancel: (id) => void timers.delete(id as number),
  });
});
const tap = (x: number, y: number, under = EMPTY) => {
  g.down(1, { x, y }, under);
  wait(40);
  g.up(1, { x, y });
};

describe("a tap", () => {
  it("is the button's, also when the finger wandered a little on a board at rest", () => {
    for (const by of [0, 9, 12, 14, 30]) {
      g.down(1, { x: 200, y: 300 }, DICE);
      g.move(1, { x: 200 + by, y: 300 });
      g.up(1, { x: 200 + by, y: 300 });
      expect(g.takesClick(), `${by} px`).toBe(false);
    }
    expect(zoom).toEqual(NO_ZOOM);
  });

  it("still counts right after a drag: only the drag's own click is taken", () => {
    zoom = { scale: 2, x: 0, y: 0 };
    g.down(1, { x: 200, y: 300 }, EMPTY);
    g.move(1, { x: 260, y: 300 });
    g.up(1, { x: 260, y: 300 });
    // No click came for the drag. A tile is tapped 100 ms later.
    wait(100);
    tap(180, 250, TILE);
    expect(g.takesClick()).toBe(false);
  });

  it("a click long after a gesture is nobody's gesture (a key pressed on a button)", () => {
    zoom = { scale: 2, x: 0, y: 0 };
    g.down(1, { x: 200, y: 300 }, EMPTY);
    g.move(1, { x: 260, y: 300 });
    g.up(1, { x: 260, y: 300 });
    wait(1000);
    expect(g.takesClick()).toBe(false);
  });
});

describe("a tap after a gesture, for which the browser may send no click", () => {
  const drag = () => {
    zoom = { scale: 2, x: 0, y: 0 };
    g.down(1, { x: 200, y: 300 }, EMPTY);
    g.move(1, { x: 260, y: 300 });
    g.up(1, { x: 260, y: 300 });
  };
  it("is told of on a button or a tile, for a moment after the gesture", () => {
    tap(60, 300, TILE);
    expect(told).toBe(0); // nothing went before it: the browser's click is certain
    drag();
    expect(told).toBe(0);
    wait(100);
    tap(60, 300, TILE);
    expect(told).toBe(1);
    wait(5000);
    tap(60, 300, TILE);
    expect(told).toBe(1);
  });
  it("not on an empty spot, nor for another drag or a long press", () => {
    drag();
    wait(100);
    tap(200, 260);
    drag();
    g.down(1, { x: 60, y: 300 }, TILE);
    wait(LONG_PRESS_MS);
    g.up(1, { x: 60, y: 300 });
    expect(told).toBe(0);
  });
});

describe("a double-tap", () => {
  it("zooms in on an empty spot, and out again", () => {
    tap(200, 260);
    wait(100);
    tap(204, 262);
    expect(zoom.scale).toBe(DOUBLE_TAP_ZOOM);
    expect(g.takesClick()).toBe(true);
    wait(1000);
    tap(200, 260);
    wait(100);
    tap(200, 260);
    expect(zoom).toEqual(NO_ZOOM);
  });

  it("is not two slow taps, two taps apart, or taps on a button", () => {
    tap(200, 260);
    wait(DOUBLE_TAP_MS);
    tap(200, 260);
    wait(1000);
    tap(200, 260);
    wait(50);
    tap(300, 260);
    wait(1000);
    tap(200, 260, DICE);
    wait(50);
    tap(200, 260, DICE);
    expect(zoom).toEqual(NO_ZOOM);
  });

  it("a touch the browser took back is not half of one", () => {
    g.down(1, { x: 200, y: 260 }, EMPTY);
    g.stop();
    wait(50);
    tap(200, 260);
    expect(zoom).toEqual(NO_ZOOM);
  });
});

describe("a pinch", () => {
  it("works with one finger planted: the second needn't move", () => {
    g.down(1, { x: 180, y: 300 }, EMPTY);
    g.down(2, { x: 220, y: 300 }, EMPTY);
    g.move(1, { x: 140, y: 300 });
    expect(zoom.scale).toBeCloseTo(2);
    expect(moving).toBe(true);
    g.up(1, { x: 140, y: 300 });
    g.up(2, { x: 220, y: 300 });
    expect(moving).toBe(false);
    expect(g.takesClick()).toBe(true);
  });

  it("two fingers resting on a tile don't open its card", () => {
    g.down(1, { x: 180, y: 300 }, TILE);
    wait(100);
    g.down(2, { x: 220, y: 300 }, EMPTY);
    wait(LONG_PRESS_MS * 2);
    expect(shown).toEqual([]);
  });

  it("goes on as a drag when one finger lifts, with no jump, and a third finger changes nothing", () => {
    g.down(1, { x: 180, y: 300 }, EMPTY);
    g.down(2, { x: 220, y: 300 }, EMPTY);
    g.move(1, { x: 140, y: 300 });
    const pinched = zoom;
    g.down(3, { x: 10, y: 10 }, EMPTY);
    g.move(3, { x: 300, y: 300 });
    expect(zoom).toEqual(pinched);
    g.up(1, { x: 140, y: 300 });
    expect(zoom).toEqual(pinched);
    g.move(2, { x: 230, y: 305 });
    expect(zoom.x).toBeCloseTo(pinched.x + 10);
    expect(zoom.y).toBeCloseTo(pinched.y + 5);
  });
});

describe("a lift that was never told", () => {
  it("doesn't leave the gestures dead: the next first finger starts afresh, and a double-tap still works", () => {
    g.down(1, { x: 200, y: 260 }, EMPTY);
    g.clear();
    tap(200, 260);
    wait(100);
    g.clear(); // said before every first finger: with none down it changes nothing
    tap(200, 260);
    expect(zoom.scale).toBe(DOUBLE_TAP_ZOOM);
  });
});

describe("a drag", () => {
  it("moves a zoomed board with the finger from where it came down, and takes its click", () => {
    zoom = { scale: 2, x: 0, y: 0 };
    g.down(1, { x: 200, y: 300 }, TILE);
    g.move(1, { x: 210, y: 300 });
    expect(zoom.x).toBe(0); // still a tap
    g.move(1, { x: 230, y: 300 });
    expect(zoom.x).toBe(30);
    g.move(1, { x: 240, y: 320 });
    expect(zoom).toMatchObject({ x: 40, y: 20 });
    g.up(1, { x: 240, y: 320 });
    expect(g.takesClick()).toBe(true);
    wait(LONG_PRESS_MS);
    expect(shown).toEqual([]);
  });
});

describe("a long press", () => {
  it("shows the tile's card once, and the lift is not a tap on it", () => {
    g.down(1, { x: 60, y: 300 }, TILE);
    wait(LONG_PRESS_MS - 1);
    expect(shown).toEqual([]);
    wait(1);
    expect(shown).toEqual([19]);
    g.up(1, { x: 60, y: 300 });
    expect(g.takesClick()).toBe(true);
  });

  it("the lift after its card opened is not a tap on the card, however late; the next tap is", () => {
    g.down(1, { x: 60, y: 300 }, TILE);
    wait(LONG_PRESS_MS);
    g.stop(); // the card is open: the board may not be touched
    wait(3000);
    expect(g.takesClick()).toBe(true);
    g.down(1, { x: 60, y: 300 }, TILE);
    wait(LONG_PRESS_MS);
    g.stop();
    g.forget(); // no click came, and a finger comes down on the card's Close
    expect(g.takesClick()).toBe(false);
  });

  it("doesn't come if the finger moved off, lifted, or the board may no longer be touched", () => {
    g.down(1, { x: 60, y: 300 }, TILE);
    g.move(1, { x: 80, y: 300 });
    wait(LONG_PRESS_MS);
    g.up(1, { x: 80, y: 300 });
    tap(60, 300, TILE);
    wait(LONG_PRESS_MS);
    g.down(1, { x: 60, y: 300 }, TILE);
    g.stop(); // a roll began, a window opened, the page was hidden
    wait(LONG_PRESS_MS);
    expect(shown).toEqual([]);
    // And the next gesture works.
    g.down(2, { x: 60, y: 300 }, TILE);
    wait(LONG_PRESS_MS);
    expect(shown).toEqual([19]);
  });
});
