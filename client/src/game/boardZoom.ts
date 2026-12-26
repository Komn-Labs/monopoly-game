/**
 * The board's zoom on a phone (13.5), as plain numbers: how far it is zoomed and where. Pinch, double-tap and drag
 * (useBoardZoom.ts) ask these what the board should look like; they are tested without a page.
 *
 * `x` and `y` move the board's middle from where it rests, in px; `scale` is 1 at rest. The limits keep the scaled
 * board over what it covered at rest: its edges never come in from where they were, so no part of it leaves the
 * screen and no gap opens beside it.
 */

export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
/** As far in as a pinch goes. */
export const MAX_ZOOM = 2.6;
/** What a double-tap zooms to. */
export const DOUBLE_TAP_ZOOM = 2;

export const isZoomed = (zoom: Zoom): boolean => zoom.scale > 1.02;

const between = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The nearest zoom the limits allow. */
export function clampZoom(zoom: Zoom, board: Size): Zoom {
  const scale = between(zoom.scale, 1, MAX_ZOOM);
  if (scale === 1) return NO_ZOOM;
  const reachX = ((scale - 1) * board.width) / 2;
  const reachY = ((scale - 1) * board.height) / 2;
  return { scale, x: between(zoom.x, -reachX, reachX), y: between(zoom.y, -reachY, reachY) };
}

/**
 * Zoom to `scale` keeping the point under `focal` (measured from the board's middle at rest) where it is, as a
 * finger on the board expects.
 */
export function zoomAround(zoom: Zoom, board: Size, focal: Point, scale: number): Zoom {
  const next = between(scale, 1, MAX_ZOOM);
  const ratio = next / zoom.scale;
  return clampZoom({ scale: next, x: focal.x - (focal.x - zoom.x) * ratio, y: focal.y - (focal.y - zoom.y) * ratio }, board);
}

/** A double-tap: zoomed in, out again; at rest, in on the spot tapped. */
export const doubleTap = (zoom: Zoom, board: Size, focal: Point): Zoom => (isZoomed(zoom) ? NO_ZOOM : zoomAround(zoom, board, focal, DOUBLE_TAP_ZOOM));

/** Drag by `by` (a finger's movement). */
export const dragBy = (zoom: Zoom, board: Size, by: Point): Zoom => clampZoom({ ...zoom, x: zoom.x + by.x, y: zoom.y + by.y }, board);

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * A pinch: two fingers that began at `from` and are now at `now` (both measured from the board's middle at rest),
 * on a board that was zoomed as `start` when they began. The board grows as the fingers spread, around where they
 * began, and follows their middle if they move together.
 */
export function pinch(start: Zoom, board: Size, from: readonly [Point, Point], now: readonly [Point, Point]): Zoom {
  const was = distance(from[0], from[1]);
  if (was < 1) return start;
  const scaled = zoomAround(start, board, middle(from[0], from[1]), start.scale * (distance(now[0], now[1]) / was));
  const before = middle(from[0], from[1]);
  const after = middle(now[0], now[1]);
  return dragBy(scaled, board, { x: after.x - before.x, y: after.y - before.y });
}

/** The CSS for a zoom. */
export const zoomTransform = (zoom: Zoom): string => `translate(${zoom.x.toFixed(1)}px, ${zoom.y.toFixed(1)}px) scale(${zoom.scale.toFixed(3)})`;
