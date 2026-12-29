/**
 * Where the pieces stand on the board, for a theme that draws them as figures
 * (the design's "Sharing a tile" page). Every player gets a place on their own
 * tile, up to six on one, none hiding another. Pure, so it can be tested.
 *
 * Worked out on a board 1728 units wide, where a corner tile is 219 wide and
 * the others 137; the results are shares of the board, in percent.
 */
import type { Player } from "@game/shared";
import { tilePlacement } from "./layout.js";

const BOARD_SIZE = 1728;
const JAIL = 10;
const TILES = 40;

/** A frame of a piece's strip beside the piece's `size`, and how far down the frame its feet are. */
const FRAME = 0.92;
export const FEET = 0.922;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Spot {
  /** Between the piece's feet. */
  x: number;
  y: number;
  size: number;
}

export interface Piece {
  player: Player;
  /** It is this player's turn: a little bigger, with a glow in their colour. */
  current: boolean;
  /** Behind the bars. */
  inCell: boolean;
  /** Looks to the left: along the bottom, the way play goes, and down the right side, in towards the board. */
  facesLeft: boolean;
  left: number;
  top: number;
  width: number;
  /** Nearer the bottom of the board is nearer the eye. */
  z: number;
}

/** A line of the 11 × 11 grid (1 to 11): where it starts and how wide it is. */
const line = (n: number): [start: number, size: number] => (n === 1 ? [4, 219] : n === 11 ? [1504, 219] : [228 + 142 * (n - 2), 137]);

export function tileBox(index: number): Box {
  const { row, col } = tilePlacement(index);
  const [x, w] = line(col);
  const [y, h] = line(row);
  return { x, y, w, h };
}

/** The cell in the Jail corner. */
const CELL: Box = { x: 88, y: 1500, w: 134, h: 146 };
/**
 * Where the bars are drawn again in front of the prisoners, in percent of the
 * board: the inside of the tile's own cell (`.jail__cell`), below the Jail sign.
 */
export const BARS_AREA = { left: percent(86.8), top: percent(1546), width: percent(136.2), height: percent(94) };

function percent(value: number): number {
  return (value / BOARD_SIZE) * 100;
}

/** A place on the board. */
export interface Point {
  x: number;
  y: number;
}
/** The same place in percent of the board. */
export const share = ({ x, y }: Point): Point => ({ x: percent(x), y: percent(y) });

/** One row of `n` along the front edge at `y`; `step` sets every second piece back, once they stand close. */
function inRow(n: number, x: number, w: number, y: number, size: number, step: number): Spot[] {
  const half = size * 0.308;
  const gap = n > 1 ? Math.min(half * 2 + 6, (w - 8 - half * 2) / (n - 1)) : 0;
  const from = x + w / 2 - (gap * (n - 1)) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: from + gap * i, y: y - (i % 2 ? step : 0), size }));
}

/** How big each piece is, by how many share the space. */
const SIDE_SIZES = [0, 0, 74, 70, 66, 64, 60];
const CORNER_SIZES = [0, 0, 82, 82, 80, 76, 72];
const NARROW_SIZES = [0, 0, 80, 72, 66];

function standIn(n: number, box: Box): Spot[] {
  const front = box.y + box.h - 16;
  if (n === 0) return [];
  if (n === 1) return [{ x: box.x + box.w - 30, y: box.y + box.h - 23, size: 82 }];
  if (box.w > 200 && box.h < 200) return inRow(n, box.x, box.w, box.y + box.h - 13, SIDE_SIZES[n] ?? 60, n > 4 ? 9 : 0);
  if (box.w > 200) return inRow(n, box.x, box.w, front, CORNER_SIZES[n] ?? 72, n > 4 ? 13 : 0);
  if (n < 5) return inRow(n, box.x, box.w, front, NARROW_SIZES[n] ?? 66, n > 3 ? 15 : 0);
  // Five or six on a narrow tile: two rows, three in front.
  return [...inRow(n - 3, box.x, box.w, front - 31, 64, 0), ...inRow(3, box.x, box.w, front + 2, 64, 0)];
}

/** Visitors stand outside the cell, down the left edge of the Jail corner. */
function visiting(n: number): Spot[] {
  if (n === 1) return [{ x: 42, y: 1700, size: 82 }];
  const size = n < 4 ? 74 : 64;
  const gap = n < 4 ? 58 : 168 / (n - 1);
  return Array.from({ length: n }, (_, i) => ({ x: n < 4 ? 42 : i % 2 ? 56 : 27, y: 1706 - gap * (n - 1 - i), size }));
}

/** How many tiles apart two tiles are, the shorter way round the board. */
function tilesApart(a: number, b: number): number {
  const apart = Math.abs(a - b) % TILES;
  return Math.min(apart, TILES - apart);
}

/**
 * The pieces on a tile, moved out of the police van's way: it drives through the
 * middle of the tile, up or down a side, along a row, or turning on a corner.
 * On a side they go to the two ends of the tile; in a row to its front edge; on
 * a corner both. A little smaller, so that they fit.
 */
function aside(spots: Spot[], tile: number): Spot[] {
  const box = tileBox(tile);
  const { side } = tilePlacement(tile);
  const toEnds = side !== "top" && side !== "bottom";
  const toFront = side !== "left" && side !== "right";
  // From left to right: the left half goes to the left end, the rest (a lone piece too) to the right end.
  const order = spots.map((_, i) => i).sort((a, b) => spots[a]!.x - spots[b]!.x);
  const firstRight = Math.floor(spots.length / 2);
  // In a row they all come forward to the front edge, a second row closer behind the first.
  const front = Math.max(...spots.map((spot) => spot.y));
  return spots.map((spot, i) => {
    const size = spot.size * 0.9;
    if (!toEnds) return { ...spot, y: box.y + box.h - 4 - (front - spot.y) * 0.5, size };
    const k = order.indexOf(i);
    const right = k >= firstRight;
    // Each further one on the same end stands a step back and a little in.
    const back = right ? k - firstRight : firstRight - 1 - k;
    const end = right ? box.x + box.w - 26 - back * 10 : box.x + 26 + back * 10;
    return { x: end, y: (toFront ? box.y + box.h - 4 : box.y + box.h - 14) - back * 26, size };
  });
}

/**
 * Every player's piece, in the order given, so a piece keeps its element while it moves.
 * `vanAt`: the police van's tile, while it drives; the pieces on that tile and the ones
 * next to it stand aside to let it through (not in the Jail, where it stops in the middle).
 */
export function placePieces(players: readonly Player[], currentPlayerId?: string, vanAt: number | null = null): Piece[] {
  return players.map((player) => {
    const tile = player.position;
    const box = tileBox(tile);
    const inCell = tile === JAIL && player.inJail;
    const sharing = players.filter((p) => p.position === tile && (tile !== JAIL || p.inJail === player.inJail));
    const standing = inCell ? standIn(sharing.length, CELL).map((s) => ({ ...s, y: s.y - 4 })) : tile === JAIL ? visiting(sharing.length) : standIn(sharing.length, box);
    const spots = vanAt !== null && tile !== JAIL && tilesApart(tile, vanAt) <= 1 ? aside(standing, tile) : standing;
    const spot = spots[sharing.indexOf(player)]!;
    const current = player.id === currentPlayerId;
    const size = spot.size * (current ? 1.15 : 1);
    const frame = size * FRAME;
    // The bigger piece of the player whose turn it is stays on the tile.
    const edge = current ? size * 0.39 + 2 : 0;
    const room = inCell ? CELL : box;
    const x = Math.max(room.x + edge, Math.min(room.x + room.w - edge, spot.x));
    return {
      player,
      current,
      inCell,
      facesLeft: tile < 10 || tile >= 30,
      left: percent(x - frame / 2),
      top: percent(spot.y - frame * FEET),
      width: percent(frame),
      z: (inCell ? 100 : 510) + Math.round((spot.y - box.y) / 2) + (current ? 60 : 0),
    };
  });
}

/** How close to the board's edge a bigger piece may stand, in percent of the board: inside its wooden frame. */
const EDGE = 0.4;

/**
 * Where a piece stands that its theme draws bigger than the others (`Motions.scale`): on the same
 * spot under its feet, but never over the board's edge (a visitor to the Jail stands in its very corner).
 */
export function grown({ left, top, width }: Pick<Piece, "left" | "top" | "width">, scale: number): Pick<Piece, "left" | "top" | "width"> {
  const wide = width * scale;
  return { left: Math.max(EDGE, Math.min(100 - EDGE - wide, left - (wide - width) / 2)), top: top - (wide - width) * FEET, width: wide };
}
