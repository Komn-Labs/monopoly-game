/**
 * The dog's or the cat's way to its tile, leg by leg: standing up, each tile it walks or runs
 * over, and each corner, which it rounds in a curve while it turns. Only for
 * show: the engine has already moved it.
 */
import type { PlayerId } from "@game/shared";
import { hopPath } from "../game/eventQueue.js";
import { headingBetween, type Heading } from "../game/policeVan.js";
import { motionMs, type Motion } from "./motions.js";

/** It walks this many tiles at most; further than that it runs. */
export const WALK_TILES = 4;
const WALK_STEP_MS = 300;
const RUN_STEP_MS = 160;
/** A very long run (a card sending it across the board) goes faster, to take at most this long. */
const MAX_RUN_MS = 2400;

export interface Leg {
  /** The tile it is on at the end of this leg. */
  position: number;
  motion: Motion;
  /** Which way it goes at the end of this leg. */
  heading: Heading;
  /** Its picture is turned over; null: the way it sat. */
  mirrored: boolean | null;
  ms: number;
  /** The frame its picture starts on, so that it carries on from a turn without a jump. */
  firstFrame: number;
  /** Rounding a corner, from a row to a side of the board or the other way. */
  corner?: "rowToSide" | "sideToRow";
}

/** What a player's dog or cat is doing on its way. Once this is gone it sits down. */
export interface Travel extends Leg {
  playerId: PlayerId;
}

const isSide = (heading: Heading): heading is "up" | "down" => heading === "up" || heading === "down";
const SIDE = { up: "Up", down: "Down" } as const;

/** Where the walk or run carries on after each turn (which frame fits the turn's last one). */
const AFTER_TURN = { walk: { side: 2, row: 2 }, run: { side: 6, row: 2 } } as const;

function turn(gait: "walk" | "run", from: Heading, to: Heading): Pick<Leg, "motion" | "mirrored" | "corner"> {
  // The pictures are drawn for the way play goes: left, up, right, down, left. Going back they are turned over.
  if (isSide(to)) return { motion: `${gait}Into${SIDE[to]}`, mirrored: from === (to === "up" ? "right" : "left"), corner: "rowToSide" };
  const side = from as "up" | "down";
  return { motion: `${gait}OutOf${SIDE[side]}`, mirrored: to === (side === "up" ? "left" : "right"), corner: "sideToRow" };
}

export function planTrip(from: number, steps: number): Leg[] {
  const path = hopPath(from, steps);
  if (path.length === 0) return [];
  const gait = path.length > WALK_TILES ? "run" : "walk";
  const stepMs = gait === "walk" ? WALK_STEP_MS : Math.min(RUN_STEP_MS, MAX_RUN_MS / path.length);
  const headings = path.map((position, i) => headingBetween(i === 0 ? from : path[i - 1]!, position));

  const first = headings[0]!;
  const standing = isSide(first) ? (`stand${SIDE[first]}` as const) : "stand";
  const legs: Leg[] = [
    { position: from, motion: standing, heading: first, mirrored: isSide(first) ? null : first === "left", ms: motionMs(standing), firstFrame: 0 },
  ];
  let firstFrame = 0;
  for (let i = 0; i < path.length; i++) {
    const heading = headings[i]!;
    const next = headings[i + 1];
    if (next && isSide(next) !== isSide(heading)) {
      // Over the corner tile to the one after it, in one curve.
      i++;
      legs.push({ ...turn(gait, heading, next), position: path[i]!, heading: next, ms: 2 * stepMs, firstFrame: 0 });
      firstFrame = AFTER_TURN[gait][isSide(next) ? "side" : "row"];
    } else {
      const motion = isSide(heading) ? (`${gait}${SIDE[heading]}` as const) : gait;
      legs.push({ position: path[i]!, motion, heading, mirrored: heading === "left", ms: stepMs, firstFrame });
    }
  }
  return legs;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Plays a trip: shows each leg and waits for it. Returns false if it was stopped on the way. */
export async function playTrip(legs: readonly Leg[], show: (leg: Leg) => void, stopped: () => boolean, wait: (ms: number) => Promise<void> = sleep): Promise<boolean> {
  for (const leg of legs) {
    show(leg);
    await wait(leg.ms);
    if (stopped()) return false;
  }
  return true;
}
