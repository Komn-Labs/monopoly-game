/**
 * What Vaultor can do on the board. He is big and slow (the owner, 23 December
 * 2026): he never runs, he walks with a giant's heavy stomp (FourWayWalker.tsx,
 * dog.css), and he waits a long while between the things he does while he waits.
 *
 * Unlike the dog and the cat he is drawn facing each of the four ways on the
 * screen ("down" faces us), so nothing is turned over, and he turns a quarter at
 * a time with a motion of its own. Standing still he faces the way he goes next
 * (trip.ts), and he turns to face us to do something while he waits. His pictures are
 * two sheets, from the owner's two packs:
 * - walk.webp: 8 frames by 12 rows, the four walks and the eight quarter turns;
 * - idle.webp: 16 frames by 4 rows, what he does while he waits. Each starts and
 *   ends on the same frame, facing us, which is also how he stands still.
 */
import type { Heading } from "../game/policeVan.js";

/** A turn names the way he faces before it and after it: a quarter turn. */
export type Turn = "down-right" | "right-up" | "up-left" | "left-down" | "down-left" | "right-down" | "up-right" | "left-up";
/** Not the pack's happy hop: he is too big and heavy to jump (the owner). */
export const IDLE_MOTIONS = ["lookAround", "wave", "coinFlip", "royalBow"] as const;
export type IdleMotion = (typeof IDLE_MOTIONS)[number];
/** Standing still: "still" facing us (the first frame of idle.webp), or facing another way (the first frame of that walk). */
export type VaultorMotion = "still" | `stand-${Exclude<Heading, "down">}` | `walk-${Heading}` | `turn-${Turn}` | IdleMotion;

/** Standing still, facing that way. */
export const standing = (heading: Heading): VaultorMotion => (heading === "down" ? "still" : `stand-${heading}`);

export const SHEETS = {
  walk: { columns: 8, rows: 12 },
  idle: { columns: 16, rows: 4 },
} as const;
export type SheetName = keyof typeof SHEETS;

const WALK_ROWS: Readonly<Record<Heading, number>> = { down: 0, right: 1, up: 2, left: 3 };
const TURN_ROWS: Readonly<Record<Turn, number>> = {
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
};

/** His walks and turns: about 11 frames a second, between the 10 he had first and 12.5, which the owner found too fast. */
export const FRAME_MS = 90;
/** A quarter turn on the spot. */
export const TURN_MS = 8 * FRAME_MS;
/** What he does while he waits takes this long: slower, 10 frames a second. */
export const IDLE_MS = 16 * 100;

export interface Strip {
  sheet: SheetName;
  row: number;
  frames: number;
}

export function stripOf(motion: VaultorMotion): Strip {
  if (motion === "still") return { sheet: "idle", row: 0, frames: 1 };
  if (motion.startsWith("stand-")) return { sheet: "walk", row: WALK_ROWS[motion.slice(6) as Heading], frames: 1 };
  if (motion.startsWith("walk-")) return { sheet: "walk", row: WALK_ROWS[motion.slice(5) as Heading], frames: 8 };
  if (motion.startsWith("turn-")) return { sheet: "walk", row: TURN_ROWS[motion.slice(5) as Turn], frames: 8 };
  return { sheet: "idle", row: IDLE_MOTIONS.indexOf(motion as IdleMotion), frames: 16 };
}

const OPPOSITE: Readonly<Record<Heading, Heading>> = { down: "up", up: "down", left: "right", right: "left" };
/** For turning right round: through this way, so he never shows us his back when he needn't. */
const HALFWAY: Readonly<Record<Heading, Heading>> = { down: "left", up: "right", left: "down", right: "down" };

/** The quarter turns from one way to another: none, one, or two for turning right round. */
export function turnsBetween(from: Heading, to: Heading): Turn[] {
  if (from === to) return [];
  if (OPPOSITE[from] === to) {
    const via = HALFWAY[from];
    return [`${from}-${via}` as Turn, `${via}-${to}` as Turn];
  }
  return [`${from}-${to}` as Turn];
}

/** He stands still at least this long between two of the things he does while he waits, and at most this long. */
export const IDLE_WAIT_MS = { min: 5000, max: 10000 } as const;

/** What to do next while waiting, and after how long: never the same thing twice in a row. Only for show, so each screen picks its own. */
export function nextIdle(last: IdleMotion | null, random: () => number = Math.random): { motion: IdleMotion; waitMs: number } {
  const choices = IDLE_MOTIONS.filter((motion) => motion !== last);
  return {
    motion: choices[Math.floor(random() * choices.length)]!,
    waitMs: IDLE_WAIT_MS.min + random() * (IDLE_WAIT_MS.max - IDLE_WAIT_MS.min),
  };
}
