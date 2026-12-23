/**
 * Vaultor's way to his tile, stride by stride: he walks each tile and rounds each
 * corner in a curve while he turns. Only for show: the engine has already moved
 * him. Standing still he faces the way play goes from his tile (`restingHeading`), so
 * he sets off straight away; sent back, he turns round first. Once there he turns, if
 * he must, to face the way he goes next, by himself (FourWayWalker.tsx), while the game goes on.
 */
import { hopPath } from "../game/eventQueue.js";
import { headingBetween, type Heading } from "../game/policeVan.js";
import { FRAME_MS, TURN_MS, turnsBetween, type VaultorMotion } from "./motions.js";

/** A tile along the bottom and the top, at his heavy pace: one step, half his walk (4 of its 8 frames). */
export const TILE_MS = 4 * FRAME_MS;
/**
 * A tile up the left side or down the right side: slower (the owner). Walking away from us
 * or towards us his legs show less, so the same pace looked faster there. Still a step a tile.
 */
export const SIDE_TILE_MS = 5 * FRAME_MS;
/** A long trip (a card sending him across the board) goes faster, so his walking takes at most this long. */
export const MAX_WALK_MS = 3600;
/**
 * The way he faces standing on a tile: the way play goes from it (the owner: on a corner he
 * turns to face his next way, ready to go, not us). Left along the bottom, up the left side,
 * right along the top, down the right side, towards us.
 */
export const restingHeading = (position: number): Heading => headingBetween(position, (position + 1) % 40);

export interface Stride {
  kind: "fourWays";
  /** The tile he is on at the end of this stride. */
  position: number;
  motion: VaultorMotion;
  /** The way he faces at the end of it. */
  heading: Heading;
  ms: number;
  /** How long once through his walk takes: two tiles. */
  walkMs: number;
  /** The frame his walk starts on: each tile is a step, from one foot coming down (frame 0 or 4) to the other. */
  firstFrame: 0 | 4;
  /** Rounding a corner, from a row to a side of the board or the other way. */
  corner?: "rowToSide" | "sideToRow";
}

const isSide = (heading: Heading) => heading === "up" || heading === "down";

/**
 * A visitor to the Jail stands in the far corner of its tile (board/standing.ts), about twice as far
 * from the tile next to it as one tile from another: a step onto it or off it takes twice as long, so
 * that he doesn't shoot across.
 */
const JAIL = 10;
const farStep = (from: number, to: number): number => (from === JAIL || to === JAIL ? 2 : 1);

export function planStrides(from: number, steps: number): Stride[] {
  const path = hopPath(from, steps);
  if (path.length === 0) return [];
  const headings = path.map((position, i) => headingBetween(i === 0 ? from : path[i - 1]!, position));
  // Each tile at its pace, all of them faster if that would take him too long.
  const baseMs = (i: number) => (isSide(headings[i]!) ? SIDE_TILE_MS : TILE_MS) * farStep(i === 0 ? from : path[i - 1]!, path[i]!);
  const pace = Math.min(1, MAX_WALK_MS / path.reduce((sum, _, i) => sum + baseMs(i), 0));
  const tileMs = (heading: Heading) => Math.floor((isSide(heading) ? SIDE_TILE_MS : TILE_MS) * pace);
  const walkMs = 2 * tileMs(headings[0]!);

  // On the spot, he turns to the way he goes: only when sent back.
  let facing = restingHeading(from);
  const strides: Stride[] = turnsBetween(facing, headings[0]!).map((turn) => {
    facing = turn.split("-")[1] as Heading;
    return { kind: "fourWays", position: from, motion: `turn-${turn}`, heading: facing, ms: TURN_MS, walkMs, firstFrame: 0 };
  });
  // Steps since he set off or came out of a corner, which starts his walk again on its first frame.
  let step = 0;
  for (let i = 0; i < path.length; i++) {
    const heading = headings[i]!;
    const next = headings[i + 1];
    if (next && next !== heading) {
      // Over the corner tile to the one after it, in one curve, turning as he goes.
      i++;
      const corner = isSide(next) ? "rowToSide" : "sideToRow";
      const ms = tileMs(heading) + tileMs(next);
      strides.push({ kind: "fourWays", position: path[i]!, motion: `turn-${heading}-${next}` as VaultorMotion, heading: next, ms, walkMs: ms, firstFrame: 0, corner });
      step = 0;
    } else {
      const ms = tileMs(heading) * farStep(i === 0 ? from : path[i - 1]!, path[i]!);
      strides.push({ kind: "fourWays", position: path[i]!, motion: `walk-${heading}`, heading, ms, walkMs: 2 * ms, firstFrame: step++ % 2 ? 4 : 0 });
    }
  }
  return strides;
}
