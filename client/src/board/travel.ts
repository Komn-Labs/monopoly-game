/**
 * A piece with legs on its way to its tile (its theme's `Look.motions`): the dog's
 * or the cat's legs (dog/trip.ts), or Vaultor's or Vesper's strides (fourWays/trip.ts). Only for
 * show: the engine has already moved it.
 */
import type { PlayerId } from "@game/shared";
import { planTrip, type Leg } from "../dog/trip.js";
import type { Motions } from "../themes/look.js";
import { planStrides, type Stride } from "../fourWays/trip.js";

/** One part of the trip. */
export type Step = Leg | Stride;

/** What a player's piece is doing on its way. Once this is gone it stops: it sits down, or turns to face us. */
export type Travel = Step & { playerId: PlayerId };

/** The way from a tile, `steps` tiles on (back, if negative), for a piece drawn that way. */
export function planWalk(motions: Motions, from: number, steps: number): Step[] {
  return motions.kind === "sideways" ? planTrip(from, steps) : planStrides(motions.cast, from, steps);
}

/** How long a part of the trip takes to get to its tile: its whole curve, for a part of a corner taken in stride. */
export const legMs = (step: Step): number => ("legMs" in step && step.legMs !== undefined ? step.legMs : step.ms);
