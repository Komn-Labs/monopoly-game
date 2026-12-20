/**
 * What the dog and the cat can do on the board. They sit until they have to go,
 * stand up, walk or run to their tile and sit down again (trip.ts plans that);
 * while they wait they do something small now and then, picked at random.
 *
 * The pictures of each are one sheet, dog.webp and ../cat/cat.webp: a row for each
 * motion and 8 square frames wide; a short row leaves the rest empty. "Up" is seen
 * from behind (the left side of the board), "Down" from the front (the right side).
 * The turns of both end on the same frames, so a trip is planned the same way.
 */
interface Strip {
  row: number;
  frames: number;
  /** How long each frame shows. A turn takes as long as its way round the corner instead. */
  frameMs: number;
  /** Plays over and over while it goes on. */
  loops?: boolean;
}

export const MOTIONS = {
  // Looking right; turned over for left.
  stand: { row: 0, frames: 4, frameMs: 100 },
  walk: { row: 1, frames: 4, frameMs: 150, loops: true },
  run: { row: 2, frames: 8, frameMs: 70, loops: true },
  sit: { row: 3, frames: 4, frameMs: 110 },
  // The dog scratches its ear, the cat licks its paw.
  groom: { row: 4, frames: 8, frameMs: 130 },
  tilt: { row: 5, frames: 8, frameMs: 160 },
  yawn: { row: 6, frames: 8, frameMs: 190 },

  // Standing up from looking right, and sitting down to look right.
  standUp: { row: 7, frames: 8, frameMs: 70 },
  walkUp: { row: 8, frames: 8, frameMs: 75, loops: true },
  runUp: { row: 9, frames: 8, frameMs: 60, loops: true },
  sitUp: { row: 10, frames: 8, frameMs: 80 },
  // From left to up, and from up to right.
  walkIntoUp: { row: 11, frames: 8, frameMs: 75 },
  runIntoUp: { row: 12, frames: 8, frameMs: 40 },
  walkOutOfUp: { row: 13, frames: 8, frameMs: 75 },
  runOutOfUp: { row: 14, frames: 8, frameMs: 40 },

  standDown: { row: 15, frames: 8, frameMs: 70 },
  walkDown: { row: 16, frames: 8, frameMs: 75, loops: true },
  runDown: { row: 17, frames: 8, frameMs: 60, loops: true },
  sitDown: { row: 18, frames: 8, frameMs: 80 },
  // From right to down, and from down to left.
  walkIntoDown: { row: 19, frames: 8, frameMs: 75 },
  runIntoDown: { row: 20, frames: 8, frameMs: 40 },
  walkOutOfDown: { row: 21, frames: 8, frameMs: 75 },
  runOutOfDown: { row: 22, frames: 8, frameMs: 40 },
} as const satisfies Record<string, Strip>;

export type Motion = keyof typeof MOTIONS;
export const ROWS = Object.keys(MOTIONS).length;
export const stripOf = (motion: Motion): Strip => MOTIONS[motion];

/** Once through a motion's frames. */
export const motionMs = (motion: Motion): number => MOTIONS[motion].frames * MOTIONS[motion].frameMs;

/** What it does while it sits and waits: groom itself, tilt its head, yawn. Each starts and ends sitting still. */
export const IDLE_MOTIONS = ["groom", "tilt", "yawn"] as const;
export type IdleMotion = (typeof IDLE_MOTIONS)[number];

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
