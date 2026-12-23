/**
 * A character drawn facing each of the four ways on the screen ("down" faces us),
 * as Vaultor (../vaultor/) and Vesper (../vesper/) are: nothing is turned over, and
 * it turns a quarter at a time with a motion of its own. Standing still it faces us
 * (trip.ts), as it does while it waits. Its pictures are two sheets, laid out as its
 * cast says:
 * - walk: its four walks and its eight quarter turns, a row each;
 * - idle: what it does while it waits, a row each, and its breathing if it has any. Each
 *   starts and ends on the same frame, facing us, which is also how it stands still.
 *
 * Its cast says where each motion is, and its pace: everything that differs from one
 * character to another. The code that plays them is the same for all.
 */
import type { Heading } from "../game/policeVan.js";

/** A turn names the way it faces before it and after it: a quarter turn. */
export type Turn = "down-right" | "right-up" | "up-left" | "left-down" | "down-left" | "right-down" | "up-right" | "left-up";
/** What it does while it waits: a name of its cast's `idleMotions`. */
export type IdleMotion = string;
/**
 * Standing still: "still" facing us (the first frame of the idle sheet), or facing another way (the first frame of
 * that walk). "breathe": facing us, breathing over and over, for a cast that has it, in place of "still".
 */
export type FourWayMotion = "still" | "breathe" | `stand-${Exclude<Heading, "down">}` | `walk-${Heading}` | `turn-${Turn}` | IdleMotion;

export interface Sheet {
  columns: number;
  rows: number;
}

/**
 * How it rounds a corner of the board, over the corner tile to the one after it, in one curve:
 * - slowly: one quarter turn over the whole curve, which takes `slower` times as long as walking
 *   the two tiles (Vaultor), and its walk starts again after it;
 * - inStride: walking on, as its pack says (Vesper): its walk to frame `turnAfter`, the turn at
 *   `turnFrameMs` a frame, then its new walk from frame `resumeAt` on to the next footfall.
 */
export type Corners = { kind: "slowly"; slower: number } | { kind: "inStride"; turnAfter: number; resumeAt: number; turnFrameMs: number };

export interface Cast {
  /** Its two sheets: how many frames across and rows down. */
  sheets: { walk: Sheet; idle: Sheet };
  /** Its rows of the walk sheet: a walk for each way, and each quarter turn. */
  walkRows: Readonly<Record<Heading, number>>;
  turnRows: Readonly<Record<Turn, number>>;
  /** Once through a walk: two steps, from one foot coming down to the same foot coming down again. A tile is a step. */
  walkFrames: number;
  turnFrames: number;
  /** What it does while it waits, in the order of the rows of the idle sheet, and how many frames each has. */
  idleMotions: readonly IdleMotion[];
  idleFrames: number;
  /** How long one of those takes. */
  idleMs: number;
  /** It stands still at least this long between two of them, and at most this long. */
  idleWaitMs: { min: number; max: number };
  /** A quarter turn on the spot. */
  turnMs: number;
  /** A tile along the bottom and the top of the board, and up or down its sides. */
  tileMs: number;
  sideTileMs: number;
  corners: Corners;
  /** A long trip (a card sending it across the board) goes faster, so its walking takes at most this long. */
  maxWalkMs: number;
  /** Its breathing, a row of the idle sheet: facing us, whenever it isn't doing anything else (Vesper). */
  breath?: { row: number; frames: number; ms: number };
}

/** Standing still, facing that way: facing us, it breathes if it can (not with reduced motion: `quiet`). */
export const standing = (heading: Heading, cast?: Cast, quiet = false): FourWayMotion =>
  heading !== "down" ? `stand-${heading}` : cast?.breath && !quiet ? "breathe" : "still";

export type SheetName = "walk" | "idle";

export interface Strip {
  sheet: SheetName;
  row: number;
  frames: number;
}

export function stripOf(cast: Cast, motion: FourWayMotion): Strip {
  if (motion === "still") return { sheet: "idle", row: 0, frames: 1 };
  if (motion === "breathe") return cast.breath ? { sheet: "idle", row: cast.breath.row, frames: cast.breath.frames } : { sheet: "idle", row: 0, frames: 1 };
  if (motion.startsWith("stand-")) return { sheet: "walk", row: cast.walkRows[motion.slice(6) as Heading], frames: 1 };
  if (motion.startsWith("walk-")) return { sheet: "walk", row: cast.walkRows[motion.slice(5) as Heading], frames: cast.walkFrames };
  if (motion.startsWith("turn-")) return { sheet: "walk", row: cast.turnRows[motion.slice(5) as Turn], frames: cast.turnFrames };
  return { sheet: "idle", row: cast.idleMotions.indexOf(motion), frames: cast.idleFrames };
}

const OPPOSITE: Readonly<Record<Heading, Heading>> = { down: "up", up: "down", left: "right", right: "left" };
/** For turning right round: through this way, so it never shows us its back when it needn't. */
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

/**
 * What to do next while waiting, and after how long: never the same thing twice in a row, when it
 * has more than one. Only for show, so each screen picks its own.
 */
export function nextIdle(cast: Cast, last: IdleMotion | null, random: () => number = Math.random): { motion: IdleMotion; waitMs: number } {
  const others = cast.idleMotions.filter((motion) => motion !== last);
  const choices = others.length > 0 ? others : cast.idleMotions;
  const { min, max } = cast.idleWaitMs;
  return { motion: choices[Math.floor(random() * choices.length)]!, waitMs: min + random() * (max - min) };
}
