/**
 * A player's piece in the waiting room (11.10): the piece from the board standing
 * on a stand in its colour, and now and then doing something of its own, picked at
 * random (the owner, 23 December 2026). The dog and the cat groom, tilt their head
 * or yawn (dog/motions.ts); Vaultor looks around, waves, flips a coin or bows, and lands
 * heavily on his stand instead of bouncing (vaultor/cast.ts); Vesper breathes all the time
 * and flips her hourglass, tilts her head, bows, hovers or dances a two-step (vesper/cast.ts);
 * the other pieces play the 8 frames they play on the board
 * when they move. A piece just picked does something at once.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { pieceName, type TokenName } from "../board/PlayerToken.js";
import { MOTIONS, ROWS, nextIdle, type IdleMotion } from "../dog/motions.js";
import { useSheetsHere } from "../loading/sheets.js";
import { isHeavy, type Look, type Motions } from "../themes/look.js";
import * as fourWays from "../fourWays/cast.js";
import { standPicture } from "./lobbyArt.js";

/** What a figure is doing: still, one of the dog's or cat's motions, one of a four-way character's (its cast's), or (any other piece) its 8 frames. */
export type StageMotion = IdleMotion | fourWays.IdleMotion | "frames" | null;

/** How soon a piece just put on its stand does something. */
export const FIRST_MOTION_MS = 700;

/**
 * Where each piece stands on its stand, as shares of the square picture: how wide
 * its square of frames is, and how far down it starts. Fitted by eye to Model
 * city's pieces and the stands (stand-*.webp), so each stands on the stand's top.
 */
const PLACE: Readonly<Record<TokenName, { width: number; top: number }>> = {
  dog: { width: 80, top: 8.5 },
  cat: { width: 80, top: 7.9 },
  car: { width: 72, top: 16 },
  ship: { width: 72, top: 15.6 },
  plane: { width: 72, top: 15.6 },
  rocket: { width: 78, top: 10.1 },
  // Big, as on the board.
  vaultor: { width: 86, top: 3.2 },
  // Tall: her feet where the fox's were.
  vesper: { width: 87, top: 2.6 },
};

/** The other pieces play their frames at this pace, twice over, so it can be seen. */
const FRAME_MS = 110;
const FRAMES_TIMES = 2;

/**
 * The frames to show: how many columns and rows the picture has, which row, how
 * many frames, the one shown when still, how long once through takes, and how many times
 * (a figure that breathes does so over and over while it does nothing else). `motions`:
 * the piece's motions in its theme, or none for a piece drawn as a strip of 8 frames.
 */
export function framesOf(
  motion: StageMotion,
  motions: Motions | undefined,
  quiet = false,
): { columns: number; rows: number; row: number; frames: number; still: number; ms: number; times: number | "infinite" } {
  if (!motions) return { columns: 8, rows: 1, row: 0, frames: 8, still: 0, ms: 8 * FRAME_MS, times: FRAMES_TIMES };
  if (motions.kind === "fourWays") {
    // Still, it stands facing us: the first frame of what it does while it waits.
    const { cast } = motions;
    if (motion && cast.idleMotions.includes(motion)) {
      const strip = fourWays.stripOf(cast, motion);
      return { ...cast.sheets.idle, row: strip.row, frames: strip.frames, still: 0, ms: cast.idleMs, times: 1 };
    }
    const strip = fourWays.stripOf(cast, fourWays.standing("down", cast, quiet));
    return { ...cast.sheets.idle, row: strip.row, frames: strip.frames, still: 0, ms: cast.breath?.ms ?? cast.idleMs, times: "infinite" };
  }
  const sit = MOTIONS.sit;
  const strip = motion && motion in MOTIONS ? MOTIONS[motion as IdleMotion] : sit;
  // Still, it sits: the last frame of sitting down.
  return { columns: 8, rows: ROWS, row: strip.row, frames: strip.frames, still: sit.frames - 1, ms: strip.frames * strip.frameMs, times: 1 };
}

/** What it does next, and after how long. */
function nextMotion(motions: Motions | undefined, last: StageMotion): { motion: StageMotion; waitMs: number } {
  if (motions?.kind === "fourWays") return fourWays.nextIdle(motions.cast, last);
  const next = nextIdle(last && last in MOTIONS ? (last as IdleMotion) : null);
  return motions ? next : { motion: "frames", waitMs: next.waitMs };
}

const quiet = (): boolean => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

export function StageFigure({ piece, look }: { piece: TokenName; look: Look }) {
  const here = useSheetsHere();
  const own = look.motions(piece);
  const ownSheet = own?.kind === "fourWays" ? own.idle : own?.sheet;
  // Until its own sheet is here (loading/sheets.ts), it plays the 8 frames the pieces without one do.
  const motions = ownSheet !== undefined && here([ownSheet]) ? own : undefined;
  const sheet = (motions && ownSheet) ?? look.figure(piece);
  const [motion, setMotion] = useState<StageMotion>(null);
  const [drawnFrom, setDrawnFrom] = useState(sheet);
  // Another sheet has other motions: what it was doing is over.
  if (drawnFrom !== sheet) {
    setDrawnFrom(sheet);
    setMotion(null);
  }
  const last = useRef<StageMotion>(null);
  const first = useRef(true);

  useEffect(() => {
    if (motion || quiet()) return;
    const next = nextMotion(motions, last.current);
    const timer = setTimeout(
      () => {
        first.current = false;
        last.current = next.motion;
        setMotion(next.motion);
      },
      first.current ? FIRST_MOTION_MS : next.waitMs,
    );
    return () => clearTimeout(timer);
  }, [motion, motions]);

  const { columns, rows, row, frames, still, ms, times } = framesOf(motion, motions, quiet());
  // Doing nothing else, a figure that can breathes.
  const breathing = !motion && times === "infinite" && frames > 1;
  const place = PLACE[piece];
  const share = (frame: number) => `${((frame / (columns - 1)) * 100).toFixed(3)}%`;
  return (
    <span className={`stage-figure ${isHeavy(own) ? "stage-figure--heavy" : ""}`}>
      <img className="stage-figure__stand" src={standPicture(piece)} alt="" width={400} height={400} draggable={false} />
      {/* Drops onto the stand once; inside, a new element for each motion, so it starts on its own first frame. */}
      <span className="stage-figure__drop" style={{ left: `${(100 - place.width) / 2}%`, top: `${place.top}%`, width: `${place.width}%` }}>
        <span
          key={motion ?? (breathing ? "breathe" : "still")}
          className={`stage-figure__frames ${motion || breathing ? "stage-figure__frames--playing" : ""}`}
          role="img"
          aria-label={pieceName(piece).replace(/^the/, "The")}
          data-motion={motion ?? (breathing ? "breathe" : "still")}
          style={
            {
              "--sheet": `url("${sheet}")`,
              "--size": `${columns * 100}% ${rows * 100}%`,
              "--y": rows > 1 ? `${((row / (rows - 1)) * 100).toFixed(3)}%` : "0%",
              "--still": share(still),
              "--last": share(frames - 1),
              "--frames": frames,
              "--play-time": `${ms}ms`,
              "--times": times,
            } as CSSProperties
          }
          onAnimationEnd={() => setMotion(null)}
        />
      </span>
    </span>
  );
}
