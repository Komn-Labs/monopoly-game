import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { NO_ZOOM, clampZoom, doubleTap, dragBy, isZoomed, pinch, zoomTransform, type Point, type Size, type Zoom } from "./boardZoom.js";

/** How long a finger must stay on a tile for the long press, and how far it may wander. */
export const LONG_PRESS_MS = 500;
const WANDER_PX = 8;
/** Two taps this close in time and place are a double-tap. */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 36;

interface Options {
  /** Gestures on (the phone layout). */
  enabled: boolean;
  /** Something that needs the whole board in sight (a piece moving, a card, a window): the zoom goes back to rest. */
  resetWhen: boolean;
  /** A long press on a tile (its index). */
  onLongPress: (tileIndex: number) => void;
  /** A short buzz for the long press, where the phone can. */
  buzz?: () => void;
}

export interface BoardZoom {
  /** On the element the gestures happen on (the stage). */
  stageProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onClickCapture: (event: MouseEvent<HTMLElement>) => void;
    ref: (element: HTMLElement | null) => void;
  };
  /** The style of the element holding the board, which is zoomed. */
  boardStyle: CSSProperties;
  zoomed: boolean;
  /** Back to rest (the button that says "Zoom out"). */
  reset: () => void;
}

/**
 * Pinch and double-tap to zoom into the board, drag to look around, and a long press on a tile (13.5). The numbers
 * are boardZoom.ts's; this reads the fingers. No pointer capture: it would move the click from the tile or the dice to the
 * stage; the moves and the lift are heard on the window instead. A drag, a pinch or a long press takes the click that follows it.
 */
export function useBoardZoom({ enabled, resetWhen, onLongPress, buzz }: Options): BoardZoom {
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const [gesturing, setGesturing] = useState(false);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const stage = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ onLongPress, buzz });
  callbacks.current = { onLongPress, buzz };
  /** After a gesture the click that follows it is not a tap. */
  const swallowClick = useRef(false);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  /** A gesture is going on: the second finger of a pinch is part of it, not a new one. */
  const active = useRef(false);

  /** The click after a gesture is taken; if none comes (the finger slid off), the next real click must not be. */
  const swallowNext = () => {
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 400);
  };

  const reset = useCallback(() => setZoom(NO_ZOOM), []);
  useEffect(() => {
    if (resetWhen || !enabled) setZoom(NO_ZOOM);
  }, [resetWhen, enabled]);

  /** The board's size at rest, and a point's place measured from its middle. */
  const measure = (): { size: Size; centre: Point } | null => {
    const board = stage.current?.querySelector<HTMLElement>(".board");
    const box = board?.getBoundingClientRect();
    if (!board || !box) return null;
    // `getBoundingClientRect` is of the zoomed board; the layout size is what it is at rest.
    const size = { width: board.offsetWidth, height: board.offsetHeight };
    const now = zoomRef.current;
    return { size, centre: { x: box.left + box.width / 2 - now.x, y: box.top + box.height / 2 - now.y } };
  };

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled || active.current || (event.pointerType === "mouse" && event.button !== 0)) return;
      active.current = true;
      const fingers = new Map<number, Point>([[event.pointerId, { x: event.clientX, y: event.clientY }]]);
      const began = { ...zoomRef.current };
      let pinchFrom: [Point, Point] | null = null;
      let moved = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let fired = false;
      const start = measure();
      const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-tile]");
      const downAt = { x: event.clientX, y: event.clientY, time: Date.now() };

      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        clearTimeout(timer);
        active.current = false;
        setGesturing(false);
      };
      const join = (e: globalThis.PointerEvent) => {
        // A second finger: a pinch. Nothing before it is a tap or a long press.
        if (fingers.has(e.pointerId) || !start) return;
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        clearTimeout(timer);
        moved = true;
        setGesturing(true);
        const [a, b] = [...fingers.values()];
        pinchFrom = [a!, b!].map((p) => ({ x: p.x - start.centre.x, y: p.y - start.centre.y })) as [Point, Point];
        began.scale = zoomRef.current.scale;
        began.x = zoomRef.current.x;
        began.y = zoomRef.current.y;
      };
      const move = (e: globalThis.PointerEvent) => {
        if (!start) return;
        if (!fingers.has(e.pointerId)) {
          join(e);
          return;
        }
        const before = fingers.get(e.pointerId)!;
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinchFrom && fingers.size >= 2) {
          const [a, b] = [...fingers.values()];
          const now = [a!, b!].map((p) => ({ x: p.x - start.centre.x, y: p.y - start.centre.y })) as [Point, Point];
          setZoom(pinch(began, start.size, pinchFrom, now));
          return;
        }
        if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > WANDER_PX) {
          if (!moved) setGesturing(true);
          moved = true;
          clearTimeout(timer);
        }
        // One finger on a zoomed board looks around.
        if (moved && isZoomed(zoomRef.current)) setZoom(dragBy(zoomRef.current, start.size, { x: e.clientX - before.x, y: e.clientY - before.y }));
      };
      const up = (e: globalThis.PointerEvent) => {
        if (!fingers.has(e.pointerId)) return;
        fingers.delete(e.pointerId);
        if (fingers.size > 0) {
          // One finger of a pinch is up: what is left is not a tap.
          pinchFrom = null;
          return;
        }
        stop();
        // A long press already showed its card: the lift is only its end.
        if (fired) {
          swallowNext();
          return;
        }
        if (moved) {
          swallowNext();
          setZoom((z) => (start ? clampZoom(z, start.size) : z));
          return;
        }
        // A tap. A second one close to it, soon, is a double-tap.
        // (A tap on a button, a tile or the dice is that button's, not a double-tap's.)
        if ((e.target as HTMLElement | null)?.closest("button, [role=button], .dice--tap")) {
          lastTap.current = null;
          return;
        }
        const previous = lastTap.current;
        const tapped = { at: Date.now(), x: e.clientX, y: e.clientY };
        if (start && previous && tapped.at - previous.at < DOUBLE_TAP_MS && Math.hypot(tapped.x - previous.x, tapped.y - previous.y) < DOUBLE_TAP_PX) {
          lastTap.current = null;
          swallowNext();
          setZoom(doubleTap(zoomRef.current, start.size, { x: tapped.x - start.centre.x, y: tapped.y - start.centre.y }));
        } else lastTap.current = tapped;
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      // A finger that stays on a tile: its card.
      if (tile) {
        timer = setTimeout(() => {
          timer = undefined;
          fired = true;
          callbacks.current.buzz?.();
          callbacks.current.onLongPress(Number(tile.dataset.tile));
        }, LONG_PRESS_MS);
      }
    },
    [enabled],
  );

  /** The click that comes after a gesture is part of it. */
  const onClickCapture = useCallback((event: MouseEvent<HTMLElement>) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  // Safari ignores `touch-action` for pinch: its own gesture is told no.
  useEffect(() => {
    if (!enabled) return;
    const stopSafari = (event: Event) => event.preventDefault();
    document.addEventListener("gesturestart", stopSafari);
    document.addEventListener("gesturechange", stopSafari);
    return () => {
      document.removeEventListener("gesturestart", stopSafari);
      document.removeEventListener("gesturechange", stopSafari);
    };
  }, [enabled]);

  return {
    stageProps: { onPointerDown, onClickCapture, ref: (element) => void (stage.current = element) },
    boardStyle: { transform: zoomTransform(zoom), transition: gesturing ? "none" : "transform 0.2s ease-out", willChange: "transform" },
    zoomed: isZoomed(zoom),
    reset,
  };
}
