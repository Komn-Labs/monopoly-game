/** Last Encore's pieces: every picture is made from the piece's one drawing (docs/last-encore/pieces.ts). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS } from "@game/shared";
import { TOKENS } from "../../board/PlayerToken.js";
import { PIECES, PIECE_NAMES, coinsOf, figureOf } from "./pieceArt.js";

const read = (path: string) => readFileSync(new URL(`./art/${path}.svg`, import.meta.url), "utf8");
const drawing = (piece: keyof typeof PIECES) => read(`pieces/${PIECES[piece].art}`);

describe("Last Encore's pieces", () => {
  it("are in the order of the players' colours, each with a drawing of its own", () => {
    expect(PIECE_NAMES).toEqual(TOKENS.map(({ name }) => name));
    expect(new Set(PIECE_NAMES.map(drawing)).size).toBe(PIECE_NAMES.length);
  });

  it.each(PIECE_NAMES)("%s: its pictures are the ones its drawing makes (if not: npx tsx docs/last-encore/pieces.ts)", (piece) => {
    const { whole, empty, jumping } = coinsOf(piece, drawing(piece));
    expect(read(`coins/coin-${piece}`)).toBe(whole);
    expect(read(`coins/empty-${piece}`)).toBe(empty);
    expect(read(`coins/pop-${piece}`)).toBe(jumping);
    expect(read(`figures/${piece}`)).toBe(figureOf(piece, drawing(piece)));
  });

  it("have a rim in their player's colour, on the whole coin and the empty one", () => {
    PIECE_NAMES.forEach((piece, i) => {
      for (const coin of [`coin-${piece}`, `empty-${piece}`]) expect(read(`coins/${coin}`)).toContain(`fill="${PLAYER_COLORS[i]!.value}"`);
    });
  });

  it("play 8 frames side by side, the first standing still", () => {
    for (const piece of PIECE_NAMES) {
      const strip = read(`figures/${piece}`);
      expect([...strip.matchAll(/<svg x="(\d+)" width="200"/g)].map(([, x]) => Number(x))).toEqual([0, 200, 400, 600, 800, 1000, 1200, 1400]);
      expect(strip).toMatch(/<svg x="0" width="200" height="200"><g transform="translate\(100 184\) rotate\(0\) scale\(-?0\.780 0\.780\)/);
    }
  });

  it("are valid SVG with nothing repeated in a tag: one mistake and the browser shows nothing", () => {
    for (const path of PIECE_NAMES.flatMap((piece) => [`coins/coin-${piece}`, `coins/empty-${piece}`, `coins/pop-${piece}`, `figures/${piece}`])) {
      for (const [tag] of read(path).matchAll(/<\w[^>]*>/g)) {
        const names = [...tag.matchAll(/\s([\w:-]+)="/g)].map(([, name]) => name);
        expect(new Set(names).size, `${path}: ${tag}`).toBe(names.length);
      }
    }
  });
});
