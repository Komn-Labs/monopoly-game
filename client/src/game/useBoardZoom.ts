import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent } from "react";
import { BoardGestures } from "./boardGestures.js";
import { NO_ZOOM, clampZoom, isZoomed, zoomTransform, type Zoom } from "./boardZoom.js";

/** How long the browser's own click is waited for before one is made (it comes at once when it comes). */
const OWN_CLICK_MS = 80;

interface Options {
  /** Gestures on (the phone layout). */
  enabled: boolean;
  /** The whole board must be in sight (a piece moving, a card, a window): it is at rest, and no gesture starts. */
  blocked: boolean;
  /** A long press on a tile (its index). */
  onLongPress: (tileIndex: number) => void;
}

export interface BoardZoom {
  /** On the element the gestures happen on (the stage). */
  stageProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onClickCapture: (event: MouseEvent<HTMLElement>) => void;
    onFocus: (event: FocusEvent<HTMLElement>) => void;
    ref: (element: HTMLElement | null) => void;
  };
  /** The style of the element holding the board, which is zoomed. */
  boardStyle: CSSProperties;
  zoomed: boolean;
  /** Back to rest (the button that says "Zoom out"). */
  reset: () => void;
}

/**
 * Pinch and double-tap to zoom into the board, drag to look around, and a long press on a tile (13.5). What the fingers mean
 * is boardGestures.ts's; this hears them. No pointer capture: it would move the click from the tile or the dice to the
 * stage, so the moves and the lift are heard on the window.
 */
export function useBoardZoom({ enabled, blocked, onLongPress }: Options): BoardZoom {
  const [held, setHeld] = useState<Zoom>(NO_ZOOM);
  const [moving, setMoving] = useState(false);
  const off = blocked || !enabled;
  // At rest in the same frame as the thing that needs it, not one later.
  const zoom = off ? NO_ZOOM : held;
  const now = useRef({ zoom, onLongPress });
  now.current = { zoom, onLongPress };
  const stage = useRef<HTMLElement | null>(null);

  /** What the finger came down on, and the click made for it if the browser sends none. */
  const pressed = useRef<{ on: Element; timer?: ReturnType<typeof setTimeout>; madeAt?: number } | null>(null);

  const [gestures] = useState(
    () =>
      new BoardGestures({
        zoom: () => now.current.zoom,
        setZoom: (next) => {
          now.current.zoom = next;
          setHeld(next);
        },
        measure: () => {
          const board = stage.current?.querySelector<HTMLElement>(".board");
          const box = stage.current?.getBoundingClientRect();
          // The board rests in the middle of its stage; its layout size is what it is at rest, however it is zoomed.
          return board && box ? { size: { width: board.offsetWidth, height: board.offsetHeight }, centre: { x: box.left + box.width / 2, y: box.top + box.height / 2 } } : null;
        },
        longPress: (tile) => now.current.onLongPress(tile),
        moving: setMoving,
        tapped: () => {
          const tap = pressed.current;
          if (!tap) return;
          tap.timer = setTimeout(() => {
            tap.timer = undefined;
            // `dispatchEvent`, not `click()`: a tile isn't a button element, and an SVG picture on it has no `click`.
            if (tap.on.isConnected) tap.on.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
            tap.madeAt = Date.now();
          }, OWN_CLICK_MS);
        },
        now: () => Date.now(),
        later: (run, ms) => setTimeout(run, ms),
        cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
      }),
  );

  const reset = useCallback(() => setHeld(NO_ZOOM), []);

  // Whatever was going on ends when the board may not be touched, and when it goes away.
  useEffect(() => {
    if (off) {
      gestures.stop();
      setHeld(NO_ZOOM);
      return;
    }
    const at = (event: globalThis.PointerEvent) => ({ x: event.clientX, y: event.clientY });
    const move = (event: globalThis.PointerEvent) => gestures.move(event.pointerId, at(event));
    const up = (event: globalThis.PointerEvent) => gestures.up(event.pointerId, at(event));
    const stop = () => gestures.stop();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      document.removeEventListener("visibilitychange", stop);
      gestures.stop();
    };
  }, [off, gestures]);
  useEffect(() => () => clearTimeout(pressed.current?.timer), []);

  // The phone is turned, or its keyboard comes: the board has another size, and other limits.
  useEffect(() => {
    const board = stage.current?.querySelector<HTMLElement>(".board");
    if (off || !board || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setHeld((zoom) => (isZoomed(zoom) ? clampZoom(zoom, { width: board.offsetWidth, height: board.offsetHeight }) : zoom)));
    watch.observe(board);
    return () => watch.disconnect();
  }, [off]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      // A finger that comes down is a new tap, also on a card over the board: what was noted of the last one ends here.
      clearTimeout(pressed.current?.timer);
      pressed.current = null;
      if (off) return gestures.forget();
      if (event.pointerType === "mouse" && event.button !== 0) return;
      // The first finger down: any other still counted is one whose lift was never told.
      if (event.isPrimary) gestures.clear();
      const target = event.target as HTMLElement;
      pressed.current = event.pointerType === "mouse" ? null : { on: target };
      const tile = target.closest<HTMLElement>("[data-tile]");
      gestures.down(event.pointerId, { x: event.clientX, y: event.clientY }, { tile: tile ? Number(tile.dataset.tile) : null, control: target.closest("button, [role=button]") !== null });
    },
    [off, gestures],
  );

  /** The click that comes after a gesture is part of it. */
  const onClickCapture = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const tap = pressed.current;
      if (event.isTrusted && tap) {
        // The browser's own click came: none is made for it. One that comes after ours is the same tap.
        clearTimeout(tap.timer);
        tap.timer = undefined;
        if (tap.madeAt !== undefined && Date.now() - tap.madeAt < 700) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
      // (A click with no pointer, from a key, is never a gesture's.)
      if (event.detail === 0 || !gestures.takesClick()) return;
      event.preventDefault();
      event.stopPropagation();
    },
    [gestures],
  );

  // A tile reached with the keyboard may be out of the zoomed view: the whole board shows again.
  const onFocus = useCallback((event: FocusEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).matches(":focus-visible") && (event.target as HTMLElement).closest(".board")) setHeld(NO_ZOOM);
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

  const [ref] = useState(() => (element: HTMLElement | null) => void (stage.current = element));
  return {
    stageProps: { onPointerDown, onClickCapture, onFocus, ref },
    boardStyle: { transform: zoomTransform(zoom), transition: moving ? "none" : "transform 0.2s ease-out", willChange: "transform" },
    zoomed: isZoomed(zoom),
    reset,
  };
}
