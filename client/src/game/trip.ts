/**
 * A move of a piece with legs (board/motions.ts): which way it goes, how fast,
 * and whether it walks or runs. Only for show: the engine has already moved it.
 */
import type { PlayerId } from "@game/shared";
import type { Motion } from "../board/motions.js";
import { hopPath } from "./eventQueue.js";
import { headingBetween, type Heading } from "./policeVan.js";

/** It walks this many tiles at most; further than that it runs. */
export const WALK_TILES = 4;
const WALK_STEP_MS = 300;
const RUN_STEP_MS = 160;
/** A very long run (a card sending it across the board) goes faster, to take at most this long. */
const MAX_RUN_MS = 2400;

/** What a piece is doing on its way. Once this is gone it sits down. */
export interface Travel {
  playerId: PlayerId;
  motion: Exclude<Motion, "sit">;
  heading: Heading;
  /** How long it takes from one tile to the next. */
  stepMs: number;
}

export interface Trip {
  gait: "walk" | "run";
  stepMs: number;
  stops: { position: number; heading: Heading }[];
}

export function planTrip(from: number, steps: number): Trip {
  const path = hopPath(from, steps);
  const gait = path.length > WALK_TILES ? "run" : "walk";
  return {
    gait,
    stepMs: gait === "walk" ? WALK_STEP_MS : Math.min(RUN_STEP_MS, MAX_RUN_MS / path.length),
    stops: path.map((position, i) => ({ position, heading: headingBetween(i === 0 ? from : path[i - 1]!, position) })),
  };
}
