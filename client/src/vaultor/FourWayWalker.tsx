import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FEET, type Piece } from "../board/standing.js";
import type { Heading } from "../game/policeVan.js";
import type { Motions } from "../themes/look.js";
import { IDLE_MS, SHEETS, TURN_MS, nextIdle, stripOf, turnsBetween, type IdleMotion, type Turn, type VaultorMotion } from "./motions.js";
import { RESTING, type Stride } from "./trip.js";

const share = (value: number) => `${value.toFixed(3)}%`;

/** Where he stopped, and the way he faces there. */
type Facing = { position: number; heading: Heading };

/**
 * Vaultor on the board (motions.ts): standing facing us and now and then doing
 * something of his own, or on his way (`travel`, from trip.ts). Once there he turns
 * to face us, a quarter at a time. His place is worked out as for any piece
 * (board/standing.ts), only bigger, on the same spot under his feet. The styles of
 * his frames are the dog's (../dog/dog.css).
 */
export function FourWayWalker({ piece, name, motions, travel }: { piece: Piece; name: string; motions: Extract<Motions, { kind: "fourWays" }>; travel: Stride | null }) {
  const { player, current, top, left, width, z } = piece;
  const [facing, setFacing] = useState<Facing | null>(null);
  const [idle, setIdle] = useState<IdleMotion | null>(null);
  const lastIdle = useRef<IdleMotion | null>(null);
  const travelling = travel !== null;
  if (travel && (facing?.position !== travel.position || facing.heading !== travel.heading)) setFacing({ position: travel.position, heading: travel.heading });
  if (travelling && idle) setIdle(null);

  // Arrived and still looking the way he went: he turns to face us. Brought here some other way, he already does.
  const here = facing?.position === player.position ? facing : null;
  const turn: Turn | null = !travel && here ? (turnsBetween(here.heading, RESTING)[0] ?? null) : null;
  const busy = travelling || turn !== null;

  useEffect(() => {
    if (busy || idle || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { motion, waitMs } = nextIdle(lastIdle.current);
    const timer = setTimeout(() => {
      lastIdle.current = motion;
      setIdle(motion);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [busy, idle]);

  const motion: VaultorMotion = travel?.motion ?? (turn ? `turn-${turn}` : (idle ?? "still"));
  const strip = stripOf(motion);
  const { columns, rows } = SHEETS[strip.sheet];
  const walking = motion.startsWith("walk-");
  const playMs = walking ? travel!.walkMs : travel ? travel.ms : turn ? TURN_MS : IDLE_MS;
  const plays = motion !== "still";
  const frames = ["piece__frames", "walker", plays && (walking ? "walker--loops" : "walker--once")].filter(Boolean).join(" ");
  // A giant on his way: each footfall shakes him, a step a tile, from his first step (not while he turns on the spot),
  // so that the shake, his walk and the stomp heard start together.
  const stomping = motions.heavy && (motion.startsWith("walk-") || travel?.corner !== undefined);
  // His steps are much shorter than a tile, so gliding at one speed he'd seem to slide: he lunges
  // forward while a leg swings and stands still as each foot comes down (frames 0 and 4 of a walk).
  const striding = motions.heavy && motion.startsWith("walk-");
  const classes = ["piece", "piece--walker", motions.heavy && "piece--heavy", current && "piece--current", travelling && "piece--travelling", stomping && "piece--stomping", striding && "piece--striding", travel?.corner && `piece--${travel.corner}`];

  // Bigger than the others, standing on the same spot.
  const grown = width * motions.scale;
  const ended = () => {
    if (turn) setFacing({ position: player.position, heading: turn.split("-")[1] as Heading });
    else setIdle(null);
  };
  return (
    <span
      className={classes.filter(Boolean).join(" ")}
      data-motion={motion}
      style={
        {
          left: share(left - (grown - width) / 2),
          top: share(top - (grown - width) * FEET),
          width: share(grown),
          zIndex: z,
          "--strip": `url("${strip.sheet === "walk" ? motions.walk : motions.idle}")`,
          "--columns": columns,
          "--rows": rows,
          "--row": strip.row,
          "--frames": strip.frames,
          "--first-frame": travel?.firstFrame ?? 0,
          "--play-time": `${playMs}ms`,
          "--leg-time": `${travel?.ms ?? 0}ms`,
          "--step-time": `${(travel?.walkMs ?? 0) / 2}ms`,
          "--player-color": player.color,
        } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      {/* A new element for each motion and each tile on his way, so each starts on its own first frame: a foot coming down. */}
      <span key={`cast ${motion} ${travel?.position}`} className={`${frames} piece__cast`} aria-hidden />
      <span key={`body ${travel?.position}`} className="piece__body">
        <span key={motion} className={`${frames} piece__figure`} role="img" aria-label={`${player.name}, ${name}`} onAnimationEnd={ended} />
      </span>
    </span>
  );
}
