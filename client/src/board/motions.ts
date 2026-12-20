/**
 * How a piece with legs moves (Look.motions): it sits until it has to go, stands
 * up, walks or runs to its tile, and sits down again. Its pictures are one sheet,
 * a row for each motion and 8 square frames wide; a short row leaves the rest empty.
 */
export type Motion = "stand" | "walk" | "run" | "sit";

interface Strip {
  row: number;
  frames: number;
  /** How long each frame shows. */
  frameMs: number;
}

export const MOTIONS: Readonly<Record<Motion, Strip>> = {
  stand: { row: 0, frames: 4, frameMs: 100 },
  walk: { row: 1, frames: 4, frameMs: 150 },
  run: { row: 2, frames: 8, frameMs: 70 },
  sit: { row: 3, frames: 4, frameMs: 110 },
};

/** Once through a motion's frames. */
export const motionMs = (motion: Motion): number => MOTIONS[motion].frames * MOTIONS[motion].frameMs;
