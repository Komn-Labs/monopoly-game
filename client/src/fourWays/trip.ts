/**
 * The way of a character drawn four ways (cast.ts) to its tile, stride by stride: it walks
 * each tile and rounds each corner in a curve while it turns. Only for show: the engine has
 * already moved it. Standing still it faces us, so it first turns on the spot to the way it
 * goes (none down the right side). Once there it turns, if it must, to face the way it goes
 * next (on a corner), then on round to face us again, by itself (FourWayWalker.tsx), while
 * the game goes on.
 */
import { hopPath } from "../game/eventQueue.js";
import { headingBetween, type Heading } from "../game/policeVan.js";
import { turnsBetween, type Cast, type FourWayMotion } from "./cast.js";

/**
 * The way play goes from a tile: left along the bottom, up the left side, right along the top,
 * down the right side, towards us. Stopped on a corner it turns to face it before it turns on
 * to face us (the owner).
 */
export const restingHeading = (position: number): Heading => headingBetween(position, (position + 1) % 40);

export interface Stride {
  kind: "fourWays";
  /** The tile it is on at the end of this stride. */
  position: number;
  motion: FourWayMotion;
  /** The way it faces at the end of it. */
  heading: Heading;
  ms: number;
  /**
   * How long its way to `position` takes, when that isn't `ms`: a corner taken in stride is
   * three strides (its walk, the turn, its new walk) along one curve, which each of them names.
   */
  legMs?: number;
  /** How long once through its walk takes: two tiles. */
  walkMs: number;
  /** The frame its walk starts on: each tile is a step, from one foot coming down (frame 0 or half its walk) to the other. */
  firstFrame: number;
  /** Rounding a corner, from a row to a side of the board or the other way. */
  corner?: "rowToSide" | "sideToRow";
}

const isSide = (heading: Heading) => heading === "up" || heading === "down";

/**
 * A visitor to the Jail stands in the far corner of its tile (board/standing.ts), about twice as far
 * from the tile next to it as one tile from another: a step onto it or off it takes twice as long, so
 * that it doesn't shoot across.
 */
const JAIL = 10;
const farStep = (from: number, to: number): number => (from === JAIL || to === JAIL ? 2 : 1);

type Part = { kind: "walk"; position: number; heading: Heading; far: number } | { kind: "corner"; position: number; heading: Heading; next: Heading };

export function planStrides(cast: Cast, from: number, steps: number): Stride[] {
  const path = hopPath(from, steps);
  if (path.length === 0) return [];
  const headings = path.map((position, i) => headingBetween(i === 0 ? from : path[i - 1]!, position));
  const tileMs = (heading: Heading) => (isSide(heading) ? cast.sideTileMs : cast.tileMs);
  const half = cast.walkFrames / 2;

  // Each tile it walks, and each corner: over the corner tile to the one after it, in one curve.
  const parts: Part[] = [];
  for (let i = 0; i < path.length; i++) {
    const heading = headings[i]!;
    const next = headings[i + 1];
    if (next && next !== heading) {
      i++;
      parts.push({ kind: "corner", position: path[i]!, heading, next });
    } else parts.push({ kind: "walk", position: path[i]!, heading, far: farStep(i === 0 ? from : path[i - 1]!, path[i]!) });
  }

  // The frame each tile's walk starts on, one foot then the other.
  const firstFrames = new Map<Part, number>();
  for (let start = 0; start < parts.length; ) {
    let end = start;
    while (end < parts.length && parts[end]!.kind === "walk") end++;
    const walks = parts.slice(start, end);
    const afterCorner = start > 0;
    const intoCorner = end < parts.length && cast.corners.kind === "inStride";
    walks.forEach((walk, k) => {
      // Taking the corner in stride, the walk before it ends a step before the turn's; otherwise
      // a walk starts on its first frame after setting off or after a slow corner.
      const foot = intoCorner ? (walks.length - 1 - k) % 2 : cast.corners.kind === "inStride" && afterCorner ? (k + 1) % 2 : k % 2;
      firstFrames.set(walk, foot * half);
    });
    start = end + 1;
  }

  // Its strides at its own pace first.
  const paced: Stride[] = [];
  for (const part of parts) {
    const { position, heading } = part;
    if (part.kind === "walk") {
      const ms = tileMs(heading) * part.far;
      paced.push({ kind: "fourWays", position, motion: `walk-${heading}`, heading, ms, walkMs: 2 * ms, firstFrame: firstFrames.get(part)! });
      continue;
    }
    const { next } = part;
    const corner = isSide(next) ? "rowToSide" : "sideToRow";
    const turn = `turn-${heading}-${next}` as FourWayMotion;
    if (cast.corners.kind === "slowly") {
      // One slow turn over the whole curve.
      const ms = (tileMs(heading) + tileMs(next)) * cast.corners.slower;
      paced.push({ kind: "fourWays", position, motion: turn, heading: next, ms, walkMs: ms, firstFrame: 0, corner });
      continue;
    }
    // Its walk on to the frame the turn starts after, the turn, and its new walk on to the next footfall.
    const { turnAfter, resumeAt, turnFrameMs } = cast.corners;
    const frameMs = (way: Heading) => tileMs(way) / half;
    const into = { ms: (turnAfter + 1 - half) * frameMs(heading), walkMs: cast.walkFrames * frameMs(heading) };
    const turning = { ms: cast.turnFrames * turnFrameMs };
    const out = { ms: (half - resumeAt) * frameMs(next), walkMs: cast.walkFrames * frameMs(next) };
    const legMs = into.ms + turning.ms + out.ms;
    paced.push(
      { kind: "fourWays", position, motion: `walk-${heading}`, heading, ...into, legMs, firstFrame: half, corner },
      { kind: "fourWays", position, motion: turn, heading: next, ...turning, walkMs: turning.ms, legMs, firstFrame: 0, corner },
      { kind: "fourWays", position, motion: `walk-${next}`, heading: next, ...out, legMs, firstFrame: resumeAt, corner },
    );
  }
  // All of them faster if that would take it too long.
  const pace = Math.min(1, cast.maxWalkMs / paced.reduce((sum, stride) => sum + stride.ms, 0));
  const faster = (ms: number) => Math.floor(ms * pace);
  const strides = paced.map((stride) => ({
    ...stride,
    ms: faster(stride.ms),
    walkMs: faster(stride.walkMs),
    ...(stride.legMs === undefined ? {} : { legMs: faster(stride.legMs) }),
  }));

  // First, on the spot, it turns from facing us to the way it goes.
  let facing: Heading = "down";
  const turns: Stride[] = turnsBetween(facing, headings[0]!).map((turn) => {
    facing = turn.split("-")[1] as Heading;
    return { kind: "fourWays", position: from, motion: `turn-${turn}`, heading: facing, ms: cast.turnMs, walkMs: cast.turnMs, firstFrame: 0 };
  });
  return [...turns, ...strides];
}
