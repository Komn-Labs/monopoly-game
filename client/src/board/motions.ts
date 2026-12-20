/**
 * How a piece with legs moves (Look.motions): it sits until it has to go, stands
 * up, walks or runs to its tile, and sits down again. While it waits it does
 * something small now and then, picked at random. Its pictures are one sheet,
 * a row for each motion and 8 square frames wide; a short row leaves the rest empty.
 */
export type Motion = "stand" | "walk" | "run" | "sit" | IdleMotion;

/** What it does while it sits and waits: scratch its ear, tilt its head, yawn. Each starts and ends sitting still. */
export const IDLE_MOTIONS = ["scratch", "tilt", "yawn"] as const;
export type IdleMotion = (typeof IDLE_MOTIONS)[number];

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
  scratch: { row: 4, frames: 8, frameMs: 130 },
  tilt: { row: 5, frames: 8, frameMs: 160 },
  yawn: { row: 6, frames: 8, frameMs: 190 },
};

/** Once through a motion's frames. */
export const motionMs = (motion: Motion): number => MOTIONS[motion].frames * MOTIONS[motion].frameMs;

/** It sits still at least this long between two idle motions, and at most this long. */
export const IDLE_WAIT_MS = { min: 2500, max: 7000 } as const;

/** What to do next while waiting, and after how long: never the same thing twice in a row. Only for show, so each screen picks its own. */
export function nextIdle(last: IdleMotion | null, random: () => number = Math.random): { motion: IdleMotion; waitMs: number } {
  const choices = IDLE_MOTIONS.filter((motion) => motion !== last);
  return {
    motion: choices[Math.floor(random() * choices.length)]!,
    waitMs: IDLE_WAIT_MS.min + random() * (IDLE_WAIT_MS.max - IDLE_WAIT_MS.min),
  };
}
