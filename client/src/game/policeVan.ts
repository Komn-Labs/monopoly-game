/**
 * The police van that fetches a player from the Go to Jail tile, or from where a
 * card sent them to jail: it leaves the Jail, drives the shorter way round the
 * board to the player (to Go to Jail the way play goes, up past Holiday), turns
 * to face you while it loads them, and drives back the same way. Only for show: the
 * engine has already sent the player to jail (`wentToJail`); the view applies
 * that once the van is back.
 *
 * The van is the owner's pictures (board/van/): `vanTrip` plans which picture
 * shows on which tile, and for how long.
 *
 * In Crownmere a jailer comes instead (jailer.ts). He makes this very trip, in the
 * same time, so a phone in the same room, which draws the van, stays in step.
 */
import { BOARD_SIZE, JAIL_INDEX, type PlayerId, type ThemeId } from "@game/shared";
import { tilePlacement } from "../board/layout.js";
import { hopPath } from "./eventQueue.js";

export type Heading = "up" | "down" | "left" | "right";

/** Which way something faces on screen when moving from one tile to the next. */
export function headingBetween(from: number, to: number): Heading {
  const a = tilePlacement(from);
  const b = tilePlacement(to);
  if (b.col !== a.col) return b.col > a.col ? "right" : "left";
  return b.row < a.row ? "up" : "down";
}

export interface VanStop {
  position: number;
  heading: Heading;
}

/**
 * The van's way: out from the Jail to `pickup`, then back to the Jail, tile by
 * tile. It goes the shorter way round; halfway round (Go to Jail), the way play goes.
 */
export function vanRoute(pickup: number, jail = JAIL_INDEX): { out: VanStop[]; back: VanStop[] } {
  const ahead = (pickup - jail + BOARD_SIZE) % BOARD_SIZE;
  const steps = ahead <= BOARD_SIZE / 2 ? ahead : ahead - BOARD_SIZE;
  const leg = (from: number, path: number[]): VanStop[] =>
    path.map((position, i) => ({ position, heading: headingBetween(i === 0 ? from : path[i - 1]!, position) }));
  return { out: leg(jail, hopPath(jail, steps)), back: leg(pickup, hopPath(pickup, -steps)) };
}

/**
 * The van's sheet, board/van/van.webp: square frames, VAN_COLUMNS wide. Row 0 is
 * a whole turn, from behind (0) round by its right side (4), the front (8) and
 * its left side (12) to behind again (16, the same as 0). The other rows drive
 * one way, over and over: left and right seen from the side.
 */
export const VAN_ROWS = { turn: 0, right: 1, left: 2, down: 3, up: 4 } as const;
export const VAN_SHEET_ROWS = 5;
export const VAN_COLUMNS = 17;
export const DRIVE_FRAMES: Record<Heading, number> = { right: 4, left: 4, down: 4, up: 4 };
/** The frame of the turn that looks like each way it drives: from behind, its right side, the front, its left side. */
export const TURN_AT: Record<Heading, number> = { up: 0, right: 4, down: 8, left: 12 };
const TURN_FRAMES = 16;

/** One picture of the van in its sheet. */
export interface VanPicture {
  row: number;
  frame: number;
}

/** Where the van is now, how it looks, and who it carries. */
export interface VanState {
  position: number;
  picture: VanPicture;
  carrying: PlayerId | null;
}

/** The van on the board now, with the whole trip it is on and how far into it this is: the jailer works out his hops from them. */
export interface VanOut extends VanState {
  trip: readonly VanStep[];
  /** In ms from the start of the trip. */
  at: number;
}

/** One moment of the van's trip: it shows like this for `ms`. */
export interface VanStep extends VanState {
  ms: number;
  /** It drives or turns; false while it waits for the player to get in (its engine idles). */
  moving: boolean;
}

/** It drives a tile this fast, shows each frame of a turn this long, and waits this long to load the player. */
export const VAN_STEP_MS = 85;
export const VAN_TURN_FRAME_MS = 55;
export const VAN_PICKUP_MS = 600;

/** How long a tile takes, and loading the player. */
export interface FetchPace {
  stepMs: number;
  pickupMs: number;
}
const VAN_PACE: FetchPace = { stepMs: VAN_STEP_MS, pickupMs: VAN_PICKUP_MS };
/**
 * Each theme's pace, the same on every screen of a room, whoever is drawn there: the jailer is a heavy man
 * on foot, so in his theme a phone's van drives slower too.
 */
export const FETCH_PACE: Readonly<Record<ThemeId, FetchPace>> = { city: VAN_PACE, lastEncore: VAN_PACE, kingdom: { stepMs: 125, pickupMs: 900 } };
/** While it loads, its lights flash: it changes between two front pictures this often. */
const PICKUP_FLASH_MS = 150;

/** The frames of the turn after `from`, up to and with `to`, going round the short way. */
export function turnFrames(from: Heading, to: Heading): number[] {
  const start = TURN_AT[from];
  const ahead = (TURN_AT[to] - start + TURN_FRAMES) % TURN_FRAMES;
  // Forwards the row runs on to 16 (behind again), so a turn past the back needs no jump; backwards 0 is 16.
  const frames: number[] = [];
  if (ahead <= TURN_FRAMES / 2) {
    for (let k = 1; k <= ahead; k++) frames.push(start + k >= VAN_COLUMNS ? start + k - TURN_FRAMES : start + k);
  } else {
    for (let k = 1; k <= TURN_FRAMES - ahead; k++) frames.push(start - k < 0 ? start - k + TURN_FRAMES : start - k);
  }
  return frames;
}

/**
 * The whole trip, picture by picture: first on the Jail, then out, a turn at each corner,
 * turning to face you while it loads `playerId` on `pickup`, and back.
 */
export function vanTrip(pickup: number, playerId: PlayerId, { stepMs, pickupMs }: FetchPace = VAN_PACE, jail = JAIL_INDEX): VanStep[] {
  const { out, back } = vanRoute(pickup, jail);
  const steps: VanStep[] = [];
  let heading: Heading | null = null;
  let position = jail;
  let carrying: PlayerId | null = null;
  let driven = 0;

  const turnTo = (to: Heading) => {
    if (heading && heading !== to) {
      for (const frame of turnFrames(heading, to)) steps.push({ position, picture: { row: VAN_ROWS.turn, frame }, carrying, ms: VAN_TURN_FRAME_MS, moving: true });
    }
    heading = to;
  };
  const drive = (stops: VanStop[]) => {
    for (const stop of stops) {
      turnTo(stop.heading);
      position = stop.position;
      steps.push({ position, picture: { row: VAN_ROWS[stop.heading], frame: driven++ % DRIVE_FRAMES[stop.heading] }, carrying, ms: stepMs, moving: true });
    }
  };

  // It starts on the Jail, already facing its way out, before it drives the first tile.
  heading = out[0]?.heading ?? "down";
  steps.push({ position, picture: { row: VAN_ROWS[heading], frame: driven++ % DRIVE_FRAMES[heading] }, carrying, ms: stepMs, moving: true });
  drive(out);
  turnTo("down");
  carrying = playerId;
  const flashes = Math.round(pickupMs / PICKUP_FLASH_MS);
  for (let i = 0; i < flashes; i++) {
    const picture = i % 2 === 0 ? { row: VAN_ROWS.turn, frame: TURN_AT.down } : { row: VAN_ROWS.down, frame: 0 };
    steps.push({ position, picture, carrying, ms: PICKUP_FLASH_MS, moving: false });
  }
  drive(back);
  return steps;
}
