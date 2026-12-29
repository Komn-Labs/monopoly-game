/**
 * The jailer, who fetches a player for the Dungeon in Crownmere in place of the
 * police van (docs/CROWNMERE.md, section 6): slow, heavy hops of two tiles, the
 * shackles, and back with the player's piece hopping behind him on a chain.
 *
 * He makes the van's trip (policeVan.ts) and works his hops out from its steps:
 * he lands on a tile as the van reaches it, and stands still where the van turns.
 * So his trip takes exactly as long, whichever of the two a screen draws.
 * Pure: `Jailer.tsx` draws it, `sound.ts` plays it.
 */
import { tileBox, share, type Point } from "../board/standing.js";
import type { VanStep } from "./policeVan.js";

/** One hop over the board, in ms from the start of the trip. */
export interface Hop {
  from: Point;
  to: Point;
  start: number;
  end: number;
  /** From when it stands at `from`, already turned the way it will go. */
  ready: number;
}

export interface JailerTrip {
  hops: Hop[];
  /** The player's piece, from where it is fetched: the same way behind him, a tile and a half later. */
  prisoner: Hop[];
  /** The shackles close: from now on the piece is his. */
  shackles: number;
  /** From the start until the gate shuts behind them. */
  ms: number;
}

const HOP_TILES = 2;
/** How far behind him the prisoner is, in tiles: the chain is never taut for long. */
const BEHIND = 1.5;

/** How far each of them steps to the side, in percent of the board. */
const ASIDE = 2.6;

/** Where he stands on a tile: in its middle, a little to the front. */
export function standsOn(tile: number): Point {
  const box = tileBox(tile);
  return share({ x: box.x + box.w / 2, y: box.y + box.h * 0.66 });
}

const between = (a: Point, b: Point, how: number): Point => ({ x: a.x + (b.x - a.x) * how, y: a.y + (b.y - a.y) * how });

/** A tile of the trip and when the van reaches it. */
interface Arrival {
  tile: number;
  at: number;
}

/** The hops along `way`, landing on each tile in time; none goes past a tile where the van waits or turns. */
function hopsAlong(way: readonly Arrival[], points: readonly Point[], stepMs: number, ready: number): Hop[] {
  const hops: Hop[] = [];
  for (let i = 0; i < way.length - 1; ) {
    let j = i + 1;
    while (j < way.length - 1 && j - i < HOP_TILES && way[j + 1]!.at - way[j]!.at <= stepMs) j++;
    hops.push({ from: points[i]!, to: points[j]!, start: way[j]!.at - (j - i) * stepMs, end: way[j]!.at, ready: hops.at(-1)?.end ?? ready });
    i = j;
  }
  return hops;
}

export function jailerTrip(trip: readonly VanStep[]): JailerTrip {
  const stepMs = trip[0]!.ms;
  const out: Arrival[] = [];
  const back: Arrival[] = [];
  let at = 0;
  let shackles = 0;
  for (const step of trip) {
    if (step.carrying !== null && back.length === 0) {
      shackles = at;
      back.push({ tile: step.position, at });
    }
    const way = back.length > 0 ? back : out;
    if (way.at(-1)?.tile !== step.position) way.push({ tile: step.position, at });
    at += step.ms;
  }
  // He stops half a tile short of the player, on the side he came from, and leaves from there.
  const tile = standsOn(back[0]!.tile);
  let pickup = tile;
  let beside = between(tile, standsOn(back[1]!.tile), 0.6);
  // On a side of the board he would hide the piece behind him: there they stand side by side, his hand with the chain between them.
  if (Math.abs(beside.x - tile.x) < 1) {
    const way = poseAt(hopsAlong(out, out.map((stop) => standsOn(stop.tile)), stepMs, 0), shackles).right ? 1 : -1;
    pickup = { x: tile.x - way * ASIDE, y: tile.y };
    beside = { x: beside.x + way * ASIDE, y: beside.y };
  }
  const outPoints = out.map((stop, i) => (i === out.length - 1 ? beside : standsOn(stop.tile)));
  const backPoints = back.map((stop, i) => (i === 0 ? beside : standsOn(stop.tile)));
  const home = hopsAlong(back, backPoints, stepMs, shackles);
  const late = BEHIND * stepMs;
  // On a corner, where he waits a moment, the piece lands short of him.
  const lands = home.map((hop, i) => (home[i + 1] && home[i + 1]!.start > hop.end ? between(hop.to, hop.from, 0.35) : hop.to));
  return {
    hops: [...hopsAlong(out, outPoints, stepMs, 0), ...home],
    prisoner: home.map((hop, i) => ({
      from: lands[i - 1] ?? pickup,
      to: lands[i]!,
      start: hop.start + late,
      // Pulled in before the gate shuts.
      end: Math.min(hop.end + late, at),
      ready: i === 0 ? 0 : hop.ready + late,
    })),
    shackles,
    ms: at,
  };
}

/** Where a hopping piece is at one moment. */
export interface Pose extends Point {
  /** How high off the board, 0 to 1. */
  lift: number;
  /** How far it leans the way it goes: back as it sets off, forward as it comes down; -1 to 1. */
  lean: number;
  /** It goes to the right (or went, on its last hop that way), so his picture is turned over. */
  right: boolean;
}

export function poseAt(hops: readonly Hop[], at: number): Pose {
  let right = false;
  let last: Hop | undefined;
  for (const hop of hops) {
    if (at < hop.ready) break;
    last = hop;
    // Up and down a side (also with a step aside) he keeps facing the way he did.
    if (Math.abs(hop.to.x - hop.from.x) > 3) right = hop.to.x > hop.from.x;
  }
  const hop = last!;
  const how = Math.min(1, Math.max(0, (at - hop.start) / (hop.end - hop.start)));
  // Heavy: slow to leave the ground, and down hard.
  const stands = how === 0 || how === 1;
  const lift = stands ? 0 : Math.sin(Math.PI * how ** 1.25);
  return { ...between(hop.from, hop.to, how * how * (3 - 2 * how)), lift, lean: stands ? 0 : -Math.sin(2 * Math.PI * how), right };
}
