/**
 * What fingers on the board mean (13.5): a pinch, a drag, a double-tap, a long press on a tile, or a plain tap that is none of
 * the board's business. Plain code: it is told of fingers and asks for a zoom, so it is tested without a page.
 *
 * A gesture takes the click that follows it only if it did something (zoomed, moved the board, showed a card). A tap that
 * wandered a little on a board at rest did nothing, so it is still a tap on the button under it.
 */
import { doubleTap, dragBy, isZoomed, pinch, type Point, type Size, type Zoom } from "./boardZoom.js";

/** How long a finger must stay on a tile for the long press, and how far it may wander meanwhile. */
export const LONG_PRESS_MS = 500;
export const WANDER_PX = 10;
/** A finger on a zoomed board drags it once it has gone this far: less is still a tap, as the browser sees it. */
export const DRAG_PX = 15;
/** Two taps this close in time and place are a double-tap. */
export const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 36;
/** The click of a gesture comes at once: a later one is somebody's own (a key pressed on a button, say). */
const CLICK_MS = 400;

/**
 * Where a page takes the gestures itself (`touch-action: none`), Chrome sends no click for a tap in the moments after a drag,
 * as if it stopped a scrolling page. For this long after a gesture a tap is told of, so its click can be made.
 */
const AFTER_GESTURE_MS = 1500;

export interface GesturePorts {
  zoom(): Zoom;
  setZoom(zoom: Zoom): void;
  /** The board's size at rest and where its middle rests on the screen; null when there is no board. */
  measure(): { size: Size; centre: Point } | null;
  longPress(tileIndex: number): void;
  /** Fingers are moving the board (so it follows them at once, with no easing). */
  moving(on: boolean): void;
  /** A tap on a button or a tile, soon after a gesture: the browser may send no click for it (see AFTER_GESTURE_MS). */
  tapped(): void;
  now(): number;
  later(run: () => void, ms: number): unknown;
  cancel(timer: unknown): void;
}

/** What a finger came down on. */
export interface Under {
  /** The tile, if it is one. */
  tile: number | null;
  /** A button, a tile or the dice: a tap is theirs, never half of a double-tap. */
  control: boolean;
}

export class BoardGestures {
  private readonly fingers = new Map<number, Point>();
  private board: { size: Size; centre: Point } | null = null;
  private timer: unknown = undefined;
  private under: Under = { tile: null, control: false };
  private downAt: Point = { x: 0, y: 0 };
  /** Two fingers: where they began, and the zoom then. */
  private pinching: { from: [Point, Point]; began: Zoom } | null = null;
  private dragging = false;
  private wandered = false;
  /** This gesture did something: the click after it is part of it. */
  private acted = false;
  private lastTap: { at: number; x: number; y: number } | null = null;
  private actedAt: number | null = null;
  /** When a gesture last did something (it stays, unlike `actedAt`). */
  private lastGesture = Number.NEGATIVE_INFINITY;

  constructor(private readonly ports: GesturePorts) {}

  down(id: number, at: Point, under: Under): void {
    if (this.fingers.size === 0) {
      // A new gesture: whatever click the last one was waiting for isn't coming.
      this.actedAt = null;
      this.board = this.ports.measure();
      if (!this.board) return;
      this.fingers.set(id, at);
      this.under = under;
      this.downAt = at;
      this.dragging = this.wandered = this.acted = false;
      const { tile } = under;
      if (tile !== null) {
        this.timer = this.ports.later(() => {
          this.timer = undefined;
          this.acted = true;
          this.ports.longPress(tile);
        }, LONG_PRESS_MS);
      }
      return;
    }
    // A second finger makes it a pinch, whether or not it ever moves; a third is not ours.
    if (this.fingers.size > 1) return;
    this.fingers.set(id, at);
    this.stopTimer();
    this.acted = true;
    this.lastTap = null;
    const [a, b] = this.points();
    this.pinching = { from: [a!, b!], began: this.ports.zoom() };
    this.ports.moving(true);
  }

  move(id: number, at: Point): void {
    const before = this.fingers.get(id);
    if (!before || !this.board) return;
    this.fingers.set(id, at);
    if (this.pinching) {
      const [a, b] = this.points();
      this.ports.setZoom(pinch(this.pinching.began, this.board.size, this.pinching.from, [a!, b!]));
      return;
    }
    const gone = Math.hypot(at.x - this.downAt.x, at.y - this.downAt.y);
    if (gone > WANDER_PX) {
      this.wandered = true;
      this.stopTimer();
    }
    if (!this.dragging) {
      if (gone <= DRAG_PX || !isZoomed(this.ports.zoom())) return;
      this.dragging = this.acted = true;
      this.ports.moving(true);
      // From where the finger came down, so the board doesn't lag behind it.
      this.ports.setZoom(dragBy(this.ports.zoom(), this.board.size, { x: at.x - this.downAt.x, y: at.y - this.downAt.y }));
      return;
    }
    this.ports.setZoom(dragBy(this.ports.zoom(), this.board.size, { x: at.x - before.x, y: at.y - before.y }));
  }

  up(id: number, at: Point): void {
    if (!this.fingers.delete(id)) return;
    if (this.fingers.size > 0) {
      // One finger of a pinch is left: it drags from where it is.
      this.pinching = null;
      this.dragging = true;
      return;
    }
    const { acted, wandered, under, board } = this;
    this.end();
    if (acted) {
      this.actedAt = this.lastGesture = this.ports.now();
      return;
    }
    if (under.control && Math.hypot(at.x - this.downAt.x, at.y - this.downAt.y) <= DRAG_PX && this.ports.now() - this.lastGesture < AFTER_GESTURE_MS) this.ports.tapped();
    if (wandered || under.control || !board) {
      this.lastTap = null;
      return;
    }
    const last = this.lastTap;
    const now = this.ports.now();
    if (last && now - last.at < DOUBLE_TAP_MS && Math.hypot(at.x - last.x, at.y - last.y) < DOUBLE_TAP_PX) {
      this.lastTap = null;
      this.actedAt = this.lastGesture = now;
      this.ports.setZoom(doubleTap(this.ports.zoom(), board.size, { x: at.x - board.centre.x, y: at.y - board.centre.y }));
    } else this.lastTap = { at: now, ...at };
  }

  /** The browser took the fingers, the page went away, or the board may not be touched now: nothing comes of it. */
  stop(): void {
    // Its long press opened a card, say, and the finger is still down: the lift's click, whenever it comes, is not for the card.
    const lifting = this.acted && this.fingers.size > 0;
    this.end();
    this.lastTap = null;
    if (lifting) this.actedAt = Number.POSITIVE_INFINITY;
  }

  /** Fingers whose lift was never told (the browser says none is down): that gesture is over. */
  clear(): void {
    if (this.fingers.size > 0) this.stop();
  }

  /** A finger came down on something that isn't the board's: what comes next is a tap of its own. */
  forget(): void {
    this.actedAt = null;
  }

  /** Whether the click now arriving belongs to the gesture just made (asked once per click). */
  takesClick(): boolean {
    const at = this.actedAt;
    this.actedAt = null;
    return at !== null && this.ports.now() - at < CLICK_MS;
  }

  /** The fingers down now, measured from the board's middle at rest. */
  private points(): Point[] {
    const { centre } = this.board!;
    return [...this.fingers.values()].map(({ x, y }) => ({ x: x - centre.x, y: y - centre.y }));
  }

  private stopTimer(): void {
    if (this.timer !== undefined) this.ports.cancel(this.timer);
    this.timer = undefined;
  }

  private end(): void {
    this.stopTimer();
    this.fingers.clear();
    this.pinching = null;
    this.dragging = false;
    this.ports.moving(false);
  }
}
