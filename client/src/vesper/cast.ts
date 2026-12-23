/**
 * Vesper (README.md): a fox mage with a lantern, tall and stately (the owner, 23 December
 * 2026). She stands a little taller than the other pieces and walks at an unhurried
 * pace, and she rounds the corners of the board without stopping, turning as she walks,
 * as her pack shows. Standing facing us she breathes, all the time, and now and then does
 * one of five things, at random (the owner). Her pictures are two sheets, from the owner's
 * packs VesperCorners, VesperIdlePack and VesperBreathing:
 * - walk.webp: 20 frames by 12 rows, her four walks (20 frames each), then her eight
 *   quarter turns (8 frames each, in the first 8 columns);
 * - idle.webp: 40 frames by 6 rows: the five things she does now and then, then her
 *   breathing (every second frame of the pack's 80). All face us, and start and end on
 *   how she stands.
 */
import type { Cast } from "../fourWays/cast.js";

/** A frame of her walk along the bottom and the top: a little quicker than the pack's 25 a second (40 ms). */
const FRAME_MS = 32;
/** Up and down the sides, slower: walking away from us or towards us the legs show less, so the same pace looks faster (as for Vaultor). */
const SIDE_FRAME_MS = 40;

export const VESPER: Cast = {
  sheets: { walk: { columns: 20, rows: 12 }, idle: { columns: 40, rows: 6 } },
  walkRows: { down: 0, right: 1, up: 2, left: 3 },
  // In the order of the pack's turns.json.
  turnRows: {
    "right-down": 4,
    "down-left": 5,
    "left-up": 6,
    "up-right": 7,
    "right-up": 8,
    "down-right": 9,
    "left-down": 10,
    "up-left": 11,
  },
  walkFrames: 20,
  turnFrames: 8,
  idleMotions: ["hourglassFlip", "curiousTilt", "royalBow", "magicHover", "twoStep"],
  idleFrames: 40,
  // At the pack's pace, 25 frames a second.
  idleMs: 40 * 40,
  // Breathing in between, long enough to be seen.
  idleWaitMs: { min: 4000, max: 8000 },
  // The pack's 80 frames at 25 a second, of which every second one is kept.
  breath: { row: 5, frames: 40, ms: 80 * 40 },
  // A quarter turn on the spot: unhurried.
  turnMs: 8 * 60,
  // A tile is a step: half her walk.
  tileMs: 10 * FRAME_MS,
  sideTileMs: 10 * SIDE_FRAME_MS,
  // As her pack says: after frame 17 of her walk the turn, at its own 25 frames a second, then her new walk from frame 2.
  corners: { kind: "inStride", turnAfter: 17, resumeAt: 2, turnFrameMs: 40 },
  maxWalkMs: 3600,
};
