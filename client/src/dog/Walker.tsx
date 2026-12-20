import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Piece } from "../board/standing.js";
import { ROWS, motionMs, nextIdle, stripOf, type IdleMotion, type Motion } from "./motions.js";
import type { Travel } from "./trip.js";

const share = (value: number) => `${value.toFixed(3)}%`;

/** How it came to the tile it sits on. */
type Arrival = Pick<Travel, "position" | "heading">;

/** Sitting down from the way it was going. */
function sitting(heading: Travel["heading"]): Motion {
  return heading === "up" ? "sitUp" : heading === "down" ? "sitDown" : "sit";
}

/**
 * The dog or the cat on the board (motions.ts): sitting and waiting, or on its way
 * (`travel`, from trip.ts). Its place is worked out as for any piece
 * (board/standing.ts); its styles are in dog.css.
 */
export function Walker({ piece, name, sheet, travel }: { piece: Piece; name: string; sheet: string; travel: Travel | null }) {
  const { player, current, left, top, width, z } = piece;
  const [arrival, setArrival] = useState<Arrival | null>(null);
  // Sitting down is played only after a trip; at the start and after an idle motion it already sits.
  const [sittingDown, setSittingDown] = useState(false);
  const [idle, setIdle] = useState<IdleMotion | null>(null);
  const lastIdle = useRef<IdleMotion | null>(null);
  const travelling = travel !== null;
  // Not while it stands up for a side (mirrored: null): it still looks the way it sat.
  if (travel && travel.mirrored !== null && (arrival?.position !== travel.position || arrival.heading !== travel.heading)) setArrival({ position: travel.position, heading: travel.heading });
  if (travelling && !sittingDown) setSittingDown(true);
  if (travelling && idle) setIdle(null);

  useEffect(() => {
    if (travelling || idle || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { motion, waitMs } = nextIdle(lastIdle.current);
    const timer = setTimeout(() => {
      lastIdle.current = motion;
      setSittingDown(false);
      setIdle(motion);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [travelling, idle]);

  // It sits looking the way it came along a row; from a side, or brought here some other way, as any piece stands.
  const here = arrival?.position === player.position ? arrival : null;
  const sitsLeft = here?.heading === "left" || (here?.heading !== "right" && piece.facesLeft);
  const mirrored = travel?.mirrored ?? sitsLeft;

  const motion = travel?.motion ?? idle ?? (here && sittingDown ? sitting(here.heading) : "sit");
  const { row, frames, loops } = stripOf(motion);
  const playMs = travel?.corner ? travel.ms : motionMs(motion);
  const plays = travelling || idle || (here && sittingDown);
  const strip = ["piece__frames", "walker", plays && (loops ? "walker--loops" : "walker--once")].filter(Boolean).join(" ");
  const classes = ["piece", "piece--walker", current && "piece--current", mirrored && "piece--left", travelling && "piece--travelling", travel?.corner && `piece--${travel.corner}`];
  return (
    <span
      className={classes.filter(Boolean).join(" ")}
      data-motion={motion}
      style={
        {
          left: share(left),
          top: share(top),
          width: share(width),
          zIndex: z,
          "--strip": `url("${sheet}")`,
          "--rows": ROWS,
          "--row": row,
          "--frames": frames,
          "--first-frame": travel?.firstFrame ?? 0,
          "--play-time": `${playMs}ms`,
          "--leg-time": `${travel?.ms ?? 0}ms`,
          "--player-color": player.color,
        } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      {/* A new element for each motion, so it starts on its own first frame. */}
      <span key={`cast ${motion}`} className={`${strip} piece__cast`} aria-hidden />
      <span className="piece__body">
        <span key={motion} className={`${strip} piece__figure`} role="img" aria-label={`${player.name}, the ${name}`} onAnimationEnd={() => setIdle(null)} />
      </span>
    </span>
  );
}
