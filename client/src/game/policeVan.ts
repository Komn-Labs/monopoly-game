/**
 * The police van that fetches a player from the Go to Jail tile: it leaves the
 * Jail, drives the way play goes (up past Holiday) to the player, picks them
 * up, and drives back the same way. Only for show: the engine has already
 * sent the player to jail (`wentToJail`); the view applies that once the van
 * is back.
 */
import { BOARD_SIZE, JAIL_INDEX, type PlayerId } from "@game/shared";
import { tilePlacement } from "../board/layout.js";
import { hopPath } from "./eventQueue.js";

export type Heading = "up" | "down" | "left" | "right";

/** Where the van is now, which way it faces, and who it carries. */
export interface VanState {
  position: number;
  heading: Heading;
  carrying: PlayerId | null;
}

export interface VanStop {
  position: number;
  heading: Heading;
}

/** Which way something faces on screen when moving from one tile to the next. */
export function headingBetween(from: number, to: number): Heading {
  const a = tilePlacement(from);
  const b = tilePlacement(to);
  if (b.col !== a.col) return b.col > a.col ? "right" : "left";
  return b.row < a.row ? "up" : "down";
}

/** The van's trip: out from the Jail to `pickup`, then back to the Jail, tile by tile. */
export function vanRoute(pickup: number, jail = JAIL_INDEX): { out: VanStop[]; back: VanStop[] } {
  const steps = (pickup - jail + BOARD_SIZE) % BOARD_SIZE;
  const leg = (from: number, path: number[]): VanStop[] =>
    path.map((position, i) => ({ position, heading: headingBetween(i === 0 ? from : path[i - 1]!, position) }));
  return { out: leg(jail, hopPath(jail, steps)), back: leg(pickup, hopPath(pickup, -steps)) };
}
