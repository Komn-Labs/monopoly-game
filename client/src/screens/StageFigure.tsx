/**
 * A player's piece in the waiting room (11.10): the piece from the board standing
 * on a stand in its colour, and now and then doing something of its own, picked at
 * random (the owner, 23 December 2026). The dog and the cat groom, tilt their head
 * or yawn (dog/motions.ts); the other pieces play the 8 frames they play on the
 * board when they move. A piece just picked does something at once.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { TokenName } from "../board/PlayerToken.js";
import { MOTIONS, ROWS, nextIdle, type IdleMotion } from "../dog/motions.js";
import type { Look } from "../themes/look.js";
import { standPicture } from "./lobbyArt.js";

/** What a figure is doing: sitting still, one of the dog's or cat's motions, or (any other piece) its 8 frames. */
export type StageMotion = IdleMotion | "frames" | null;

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
  crown: { width: 72, top: 16 },
  fox: { width: 76, top: 12.3 },
};

/** The other pieces play their frames at this pace, twice over, so it can be seen. */
const FRAME_MS = 110;
const FRAMES_TIMES = 2;

/**
 * The frames to show: which row of the picture, how many frames, the one shown
 * when still, and how long once through takes. `sheet`: the piece has a sheet of
 * motions (the dog, the cat); without one it has a strip of 8 frames.
 */
export function framesOf(motion: StageMotion, sheet: boolean): { rows: number; row: number; frames: number; still: number; ms: number; times: number } {
  if (!sheet) return { rows: 1, row: 0, frames: 8, still: 0, ms: 8 * FRAME_MS, times: FRAMES_TIMES };
  const sit = MOTIONS.sit;
  const strip = motion && motion !== "frames" ? MOTIONS[motion] : sit;
  // Still, it sits: the last frame of sitting down.
  return { rows: ROWS, row: strip.row, frames: strip.frames, still: sit.frames - 1, ms: strip.frames * strip.frameMs, times: 1 };
}

const quiet = (): boolean => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

export function StageFigure({ piece, look }: { piece: TokenName; look: Look }) {
  const motions = look.motions(piece);
  const sheet = motions ?? look.figure(piece);
  const [motion, setMotion] = useState<StageMotion>(null);
  const last = useRef<IdleMotion | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (motion || quiet()) return;
    const next = nextIdle(last.current);
    const timer = setTimeout(
      () => {
        first.current = false;
        if (motions) last.current = next.motion;
        setMotion(motions ? next.motion : "frames");
      },
      first.current ? FIRST_MOTION_MS : next.waitMs,
    );
    return () => clearTimeout(timer);
  }, [motion, motions]);

  const { rows, row, frames, still, ms, times } = framesOf(motion, motions !== undefined);
  const place = PLACE[piece];
  const share = (frame: number) => `${((frame / 7) * 100).toFixed(3)}%`;
  return (
    <span className="stage-figure">
      <img className="stage-figure__stand" src={standPicture(piece)} alt="" width={400} height={400} draggable={false} />
      {/* Drops onto the stand once; inside, a new element for each motion, so it starts on its own first frame. */}
      <span className="stage-figure__drop" style={{ left: `${(100 - place.width) / 2}%`, top: `${place.top}%`, width: `${place.width}%` }}>
        <span
          key={motion ?? "still"}
          className={`stage-figure__frames ${motion ? "stage-figure__frames--playing" : ""}`}
          role="img"
          aria-label={`The ${piece}`}
          data-motion={motion ?? "still"}
          style={
            {
              "--sheet": `url("${sheet}")`,
              "--size": `800% ${rows * 100}%`,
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
