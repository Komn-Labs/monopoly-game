import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FEET, type Piece } from "../board/standing.js";
import type { Heading } from "../game/policeVan.js";
import type { Motions } from "../themes/look.js";
import { nextIdle, standing, stripOf, turnsBetween, type FourWayMotion, type IdleMotion, type Turn } from "./cast.js";
import { restingHeading, type Stride } from "./trip.js";

const share = (value: number) => `${value.toFixed(3)}%`;
const reducedMotion = () => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
/** How close to the board's edge it may stand, in percent of the board: inside its wooden frame. */
const EDGE = 0.4;

/** Where it stopped, the way it faces there, and whether he has turned there yet (then only towards us). */
type Facing = { position: number; heading: Heading; ready: boolean };

/**
 * A character drawn four ways on the board (cast.ts), as Vaultor and Vesper are: standing
 * facing us, or on its way (`travel`, from trip.ts). Once there it turns, a quarter at a
 * time: on a corner first to face its next way, then on round to face us (the owner). Now
 * and then it does something of its own, drawn facing us. Its place is worked out as for
 * any piece (board/standing.ts), bigger if its theme says so, on the same spot under its
 * feet. The styles of its frames are the dog's (../dog/dog.css).
 */
export function FourWayWalker({ piece, name, motions, travel }: { piece: Piece; name: string; motions: Extract<Motions, { kind: "fourWays" }>; travel: Stride | null }) {
  const { player, current, top, left, width, z } = piece;
  const { cast } = motions;
  const [facing, setFacing] = useState<Facing | null>(null);
  const [idle, setIdle] = useState<IdleMotion | null>(null);
  const lastIdle = useRef<IdleMotion | null>(null);
  const travelling = travel !== null;
  if (travel && (facing?.position !== travel.position || facing.heading !== travel.heading)) setFacing({ position: travel.position, heading: travel.heading, ready: false });
  if (travelling && idle) setIdle(null);

  // The way it faces: as it stopped, or (brought here some other way) towards us.
  const here = facing?.position === player.position ? facing : null;
  const heading = here?.heading ?? "down";
  // Stopped on a corner, it first turns a quarter to face the way play goes from it; then (or at once) to face us.
  const rest = restingHeading(player.position);
  const toRest = here !== null && !here.ready && heading !== rest && heading !== "down" && turnsBetween(heading, rest).length === 1;
  const turn: Turn | null = travel ? null : (turnsBetween(heading, toRest ? rest : "down")[0] ?? null);
  const acting = !travel && !turn ? idle : null;

  useEffect(() => {
    if (travelling || idle || turn || reducedMotion()) return;
    const { motion, waitMs } = nextIdle(cast, lastIdle.current);
    const timer = setTimeout(() => {
      lastIdle.current = motion;
      setIdle(motion);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [travelling, idle, turn, cast]);

  const motion: FourWayMotion = travel?.motion ?? (turn ? `turn-${turn}` : (acting ?? standing(heading, cast, reducedMotion())));
  const strip = stripOf(cast, motion);
  const { columns, rows } = cast.sheets[strip.sheet];
  const walking = motion.startsWith("walk-");
  // Walking and breathing go on and on; a turn and what it does now and then play once.
  const loops = walking || motion === "breathe";
  const playMs = walking ? travel!.walkMs : travel ? travel.ms : turn ? cast.turnMs : motion === "breathe" ? cast.breath!.ms : cast.idleMs;
  const plays = strip.frames > 1;
  const frames = ["piece__frames", "walker", plays && (loops ? "walker--loops" : "walker--once")].filter(Boolean).join(" ");
  // A giant on his way (Vaultor): each footfall shakes him, a step a tile, from his first step (not while he turns on the spot),
  // so that the shake, his walk and the stomp heard start together.
  const stomping = motions.heavy && (motion.startsWith("walk-") || travel?.corner !== undefined);
  const classes = ["piece", "piece--walker", motions.heavy && "piece--heavy", current && "piece--current", travelling && "piece--travelling", stomping && "piece--stomping", travel?.corner && `piece--${travel.corner}`];

  // Bigger than the others if its theme says so, standing on the same spot, but never over the board's edge (a visitor to the Jail
  // stands in its very corner).
  const grown = width * motions.scale;
  const grownLeft = Math.max(EDGE, Math.min(100 - EDGE - grown, left - (grown - width) / 2));
  const ended = () => {
    if (turn) {
      const end = turn.split("-")[1] as Heading;
      // After any turn there it goes on round to face us: only the first can be to its next way.
      setFacing({ position: player.position, heading: end, ready: true });
    } else if (acting) setIdle(null);
  };
  return (
    <span
      className={classes.filter(Boolean).join(" ")}
      data-motion={motion}
      style={
        {
          left: share(grownLeft),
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
          "--leg-time": `${travel?.legMs ?? travel?.ms ?? 0}ms`,
          "--step-time": `${(travel?.walkMs ?? 0) / 2}ms`,
          "--player-color": player.color,
        } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      {/* A new element for each motion and each tile on its way, so each starts on its own first frame: a foot coming down. */}
      <span key={`cast ${motion} ${travel?.position}`} className={`${frames} piece__cast`} aria-hidden />
      <span key={`body ${travel?.position}`} className="piece__body">
        <span key={motion} className={`${frames} piece__figure`} role="img" aria-label={`${player.name}, ${name}`} onAnimationEnd={ended} />
      </span>
    </span>
  );
}
