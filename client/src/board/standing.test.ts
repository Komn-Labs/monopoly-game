/** Every piece has its own place on its tile, whoever it shares it with. */
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS, createGame, type Player } from "@game/shared";
import { FEET, placePieces, tileBox, type Piece } from "./standing.js";

const JAIL = 10;
const SIZE = 1728;

function players(n: number, position: number, jailed = 0): Player[] {
  const game = createGame({ players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!.value })) });
  return game.players.slice(0, n).map((p, i) => ({ ...p, position, inJail: i < jailed }));
}

/** Between a piece's feet, on the 1728-wide board. */
function base(piece: Piece) {
  const width = (piece.width / 100) * SIZE;
  return { x: (piece.left / 100) * SIZE + width / 2, y: (piece.top / 100) * SIZE + width * FEET };
}

describe("tileBox", () => {
  it("puts Start at the bottom right and the tiles round the board", () => {
    expect(tileBox(0)).toEqual({ x: 1504, y: 1504, w: 219, h: 219 });
    expect(tileBox(20)).toEqual({ x: 4, y: 4, w: 219, h: 219 });
    expect(tileBox(1)).toMatchObject({ x: 1364, w: 137, h: 219 });
    expect(tileBox(39)).toMatchObject({ y: 1364, w: 219, h: 137 });
  });
});

describe("placePieces", () => {
  it.each([1, 2, 3, 4, 5, 6])("stands %i on any tile, each on its own spot and on that tile", (n) => {
    for (let tile = 0; tile < 40; tile++) {
      const box = tileBox(tile);
      const pieces = placePieces(players(n, tile), "p0");
      expect(pieces).toHaveLength(n);
      const spots = pieces.map(base);
      for (const { x, y } of spots) {
        expect(x).toBeGreaterThan(box.x);
        expect(x).toBeLessThan(box.x + box.w);
        expect(y).toBeGreaterThan(box.y);
        expect(y).toBeLessThan(box.y + box.h);
      }
      // No two stand so close that one hides the other.
      for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(12);
    }
  });

  it("keeps prisoners in the cell, behind the visitors", () => {
    const pieces = placePieces(players(5, JAIL, 2), "p4");
    expect(pieces.map((p) => p.inCell)).toEqual([true, true, false, false, false]);
    for (const piece of pieces) expect(base(piece).x > 88).toBe(piece.inCell);
    // The bars are drawn at 300, between them (themes/city/city.css).
    for (const piece of pieces) expect(piece.z < 300).toBe(piece.inCell);
  });

  it("turns a piece to look the way play goes along the bottom and the top, and in towards the board on the sides", () => {
    const looksLeft = (tile: number) => placePieces(players(1, tile))[0]!.facesLeft;
    expect([0, 5, 9, 31, 39].map(looksLeft)).toEqual([true, true, true, true, true]);
    expect([10, 15, 20, 25, 29].map(looksLeft)).toEqual([false, false, false, false, false]);
  });

  it("makes the piece of the player whose turn it is bigger, and only that one", () => {
    const pieces = placePieces(players(3, 24), "p1");
    expect(pieces.map((p) => p.current)).toEqual([false, true, false]);
    expect(pieces[1]!.width).toBeGreaterThan(pieces[0]!.width);
    expect(pieces[0]!.width).toBe(pieces[2]!.width);
  });

  it("keeps the players' order, so a piece keeps its element as it moves", () => {
    const list = players(4, 3).map((p, i) => ({ ...p, position: [30, 3, 3, 12][i]! }));
    expect(placePieces(list).map((p) => p.player.id)).toEqual(["p0", "p1", "p2", "p3"]);
  });
});
