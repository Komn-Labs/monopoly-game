import { useLayoutEffect, useMemo, useRef } from "react";
import type { Player } from "@game/shared";
import { jailerTrip, poseAt, type JailerTrip, type Pose } from "../game/jailer.js";
import type { VanOut } from "../game/policeVan.js";
import { StillFigure } from "./Pieces.js";
import picture from "../themes/kingdom/art/jailer.webp?url&no-inline";

/** How high he hops, and a hopping prisoner, in percent of the board; and how far they lean, in degrees. */
const HIGH = { jailer: 2.6, prisoner: 2.2 };
const LEAN = { jailer: 5, prisoner: 7 };
/** From his feet to the shackles in his raised hand, and to the middle of the prisoner, in percent of the board. */
const HAND = { x: 2.8, y: 6.2 };
const MIDDLE = 2.5;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const place = (element: HTMLElement | null, pose: Pose, high: number, lean: number) => {
  if (!element) return;
  element.style.left = `${pose.x}%`;
  element.style.top = `${pose.y}%`;
  element.style.setProperty("--lift", `${pose.lift * high}cqmin`);
  element.style.setProperty("--lean", `${(pose.right ? 1 : -1) * pose.lean * lean}deg`);
  element.style.setProperty("--off", String(pose.lift));
  element.dataset.faces = pose.right ? "right" : "left";
};

/** The chain from his hand to the prisoner: it hangs the lower, the closer they are. */
export function chainPath(jailer: Pose, prisoner: Pose): string {
  const hand = { x: jailer.x + (jailer.right ? -HAND.x : HAND.x), y: jailer.y - HAND.y - jailer.lift * HIGH.jailer };
  const held = { x: prisoner.x, y: prisoner.y - MIDDLE - prisoner.lift * HIGH.prisoner };
  const sag = Math.max(0.4, 5 - Math.hypot(hand.x - held.x, hand.y - held.y) * 0.4);
  const n = (value: number) => value.toFixed(2);
  return `M${n(hand.x)} ${n(hand.y)}Q${n((hand.x + held.x) / 2)} ${n((hand.y + held.y) / 2 + sag)} ${n(held.x)} ${n(held.y)}`;
}

/**
 * The jailer of Crownmere on his way, over the board, and the player's piece he
 * brings on a chain (docs/CROWNMERE.md, section 6). He moves by himself from when
 * he appears; `van`, which the playback changes, keeps him in step with it.
 */
export function Jailer({ van, prisoner }: { van: VanOut; prisoner?: Player }) {
  const trip: JailerTrip = useMemo(() => jailerTrip(van.trip), [van.trip]);
  const him = useRef<HTMLSpanElement>(null);
  const piece = useRef<HTMLSpanElement>(null);
  const chain = useRef<SVGGElement>(null);
  /** When the trip began, on this page's clock. */
  const began = useRef(0);

  // Before the first paint, and again whenever the playback says where in the trip it is.
  useLayoutEffect(() => {
    const now = performance.now() - van.at;
    if (Math.abs(now - began.current) > 60) began.current = now;
  }, [van]);

  useLayoutEffect(() => {
    let frame = 0;
    const still = reducedMotion();
    const draw = () => {
      const at = still ? van.at : performance.now() - began.current;
      const jailer = poseAt(trip.hops, at);
      const held = poseAt(trip.prisoner, at);
      place(him.current, jailer, HIGH.jailer, LEAN.jailer);
      place(piece.current, held, HIGH.prisoner, LEAN.prisoner);
      const d = chainPath(jailer, held);
      chain.current?.querySelectorAll("path").forEach((path) => path.setAttribute("d", d));
      if (!still) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
    // `van.at` only matters where nothing moves, and there it is set once.
    // The piece and the chain come with the prisoner: they are placed before they are first seen.
  }, [trip, prisoner !== undefined]);

  return (
    <div className="jailer" aria-hidden>
      {prisoner && (
        <span ref={piece} className="jailer__piece">
          <span className="jailer__ground" />
          <StillFigure color={prisoner.color} className="jailer__figure" />
        </span>
      )}
      <span ref={him} className="jailer__man">
        <span className="jailer__ground" />
        <img className="jailer__figure" src={picture} alt="" draggable={false} />
      </span>
      {prisoner && (
        <svg className="jailer__chain" viewBox="0 0 100 100">
          <g ref={chain}>
            <path />
            <path />
          </g>
        </svg>
      )}
    </div>
  );
}
