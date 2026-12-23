/**
 * Vaultor (README.md). He is big and slow (the owner, 23 December 2026): he never runs,
 * he walks with a giant's heavy stomp (../fourWays/FourWayWalker.tsx, dog.css), and he
 * waits a long while between the things he does while he waits. His pictures are two
 * sheets, from the owner's two packs:
 * - walk.webp: 8 frames by 12 rows, the four walks and the eight quarter turns;
 * - idle.webp: 16 frames by 4 rows, what he does while he waits.
 */
import type { Cast } from "../fourWays/cast.js";

/** Not the pack's happy hop: he is too big and heavy to jump (the owner). */
export const IDLE_MOTIONS = ["lookAround", "wave", "coinFlip", "royalBow"] as const;

/** His walks and turns: about 11 frames a second, between the 10 he had first and 12.5, which the owner found too fast. */
const FRAME_MS = 90;

export const VAULTOR: Cast = {
  sheets: { walk: { columns: 8, rows: 12 }, idle: { columns: 16, rows: 4 } },
  walkRows: { down: 0, right: 1, up: 2, left: 3 },
  turnRows: {
    // Turning to his own left (facing us, a left turn goes to the right of the screen) …
    "down-right": 4,
    "right-up": 5,
    "up-left": 6,
    "left-down": 7,
    // … and to his own right.
    "down-left": 8,
    "right-down": 9,
    "up-right": 10,
    "left-up": 11,
  },
  walkFrames: 8,
  turnFrames: 8,
  idleMotions: IDLE_MOTIONS,
  idleFrames: 16,
  // What he does while he waits: slower, 10 frames a second.
  idleMs: 16 * 100,
  idleWaitMs: { min: 5000, max: 10000 },
  // A quarter turn on the spot: slow, slower than his walk (the owner).
  turnMs: 8 * 120,
  // A tile along the bottom and the top, at his heavy pace: one step, half his walk (4 of its 8 frames).
  tileMs: 4 * FRAME_MS,
  // Up the left side or down the right side: slower (the owner). Walking away from us or towards us his
  // legs show less, so the same pace looked faster there. Still a step a tile.
  sideTileMs: 5 * FRAME_MS,
  // Rounding a corner, over two tiles, takes this much longer than walking them: he turns slowly (the owner).
  corners: { kind: "slowly", slower: 1.25 },
  maxWalkMs: 3600,
};
