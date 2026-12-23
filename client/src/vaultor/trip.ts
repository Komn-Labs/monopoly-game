/**
 * Vaultor's way to his tile, stride by stride: he turns from facing us to the way
 * he goes, walks each tile, and rounds each corner in a curve while he turns.
 * Only for show: the engine has already moved him. Once there he turns to face
 * us again by himself (FourWayWalker.tsx), while the game goes on.
 */
import { hopPath } from "../game/eventQueue.js";
import { headingBetween, type Heading } from "../game/policeVan.js";
import { FRAME_MS, TURN_MS, turnsBetween, type VaultorMotion } from "./motions.js";

/** A tile at his heavy pace: one step, half his walk (4 of its 8 frames). */
export const TILE_MS = 4 * FRAME_MS;
/** A long trip (a card sending him across the board) goes faster, so his walking takes at most this long. */
export const MAX_WALK_MS = 3600;
/** He stands facing us. */
export const RESTING: Heading = "down";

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
  /** Rounding a corner, from a row to a side of the board or the other way. */
  corner?: "rowToSide" | "sideToRow";
}

const isSide = (heading: Heading) => heading === "up" || heading === "down";

export function planStrides(from: number, steps: number): Stride[] {
  const path = hopPath(from, steps);
  if (path.length === 0) return [];
  const tileMs = Math.floor(Math.min(TILE_MS, MAX_WALK_MS / path.length));
  const walkMs = 2 * tileMs;
  const headings = path.map((position, i) => headingBetween(i === 0 ? from : path[i - 1]!, position));

  // On the spot, he turns to the way he goes.
  let facing = RESTING;
  const strides: Stride[] = turnsBetween(RESTING, headings[0]!).map((turn) => {
    facing = turn.split("-")[1] as Heading;
    return { kind: "fourWays", position: from, motion: `turn-${turn}`, heading: facing, ms: TURN_MS, walkMs };
  });
  for (let i = 0; i < path.length; i++) {
    const heading = headings[i]!;
    const next = headings[i + 1];
    if (next && next !== heading) {
      // Over the corner tile to the one after it, in one curve, turning as he goes.
      i++;
      const corner = isSide(next) ? "rowToSide" : "sideToRow";
      strides.push({ kind: "fourWays", position: path[i]!, motion: `turn-${heading}-${next}` as VaultorMotion, heading: next, ms: 2 * tileMs, walkMs, corner });
    } else {
      strides.push({ kind: "fourWays", position: path[i]!, motion: `walk-${heading}`, heading, ms: tileMs, walkMs });
    }
  }
  return strides;
}
