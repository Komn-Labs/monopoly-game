import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, groupTiles, isOwnable, mortgageValue, tileNamed, type ColorGroup, type PropertyTile } from "./index.js";

describe("board", () => {
  it("has 40 tiles with matching indexes", () => {
    expect(BOARD).toHaveLength(BOARD_SIZE);
    BOARD.forEach((tile, i) => expect(tile.index).toBe(i));
  });

  it("has the four corners in the right places", () => {
    expect(BOARD[0]?.type).toBe("start");
    expect(BOARD[10]?.type).toBe("jail");
    expect(BOARD[20]?.type).toBe("holiday");
    expect(BOARD[30]?.type).toBe("goToJail");
  });

  it("has 8 colour groups of 2 or 3 properties", () => {
    const groups = new Map<ColorGroup, PropertyTile[]>();
    for (const tile of BOARD) {
      if (tile.type === "property") {
        groups.set(tile.group, [...(groups.get(tile.group) ?? []), tile]);
      }
    }
    expect(groups.size).toBe(8);
    for (const tiles of groups.values()) {
      expect(tiles.length === 2 || tiles.length === 3).toBe(true);
      // Every property in a group shares a house cost.
      expect(new Set(tiles.map((t) => t.houseCost)).size).toBe(1);
    }
  });

  it("has 4 stations and 2 utilities", () => {
    expect(BOARD.filter((t) => t.type === "station")).toHaveLength(4);
    expect(BOARD.filter((t) => t.type === "utility")).toHaveLength(2);
  });

  it("has rent that rises with each house", () => {
    for (const tile of BOARD) {
      if (tile.type !== "property") continue;
      for (let i = 1; i < tile.rent.length; i++) {
        expect(tile.rent[i]).toBeGreaterThan(tile.rent[i - 1]!);
      }
    }
  });

  it("has prices and rents that rise from place to place in every set of three", () => {
    const groups = [...new Set(BOARD.flatMap((t) => (t.type === "property" ? [t.group] : [])))];
    const sets = groups.map((group) => groupTiles(group).map((i) => BOARD[i] as PropertyTile)).filter((tiles) => tiles.length === 3);
    expect(sets).toHaveLength(6);
    for (const [first, second, third] of sets as [PropertyTile, PropertyTile, PropertyTile][]) {
      for (const [cheap, dear] of [[first, second], [second, third]] as const) {
        expect(dear.price, `${dear.name} against ${cheap.name}`).toBeGreaterThan(cheap.price);
        dear.rent.forEach((rent, houses) => expect(rent, `${dear.name} with ${houses}`).toBeGreaterThan(cheap.rent[houses]!));
      }
    }
  });

  it("has unique names for every ownable tile", () => {
    const names = BOARD.filter((t) => t.type === "property" || t.type === "station" || t.type === "utility").map(
      (t) => t.name,
    );
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("mortgageValue", () => {
  it("is half the price", () => {
    const tile = (name: string) => {
      const found = BOARD[tileNamed(name)]!;
      if (!isOwnable(found)) throw new Error(`${name} can't be owned`);
      return found;
    };
    expect(mortgageValue(tile("Mudbrook"))).toBe(30);
    expect(mortgageValue(tile("North Station"))).toBe(100);
    expect(mortgageValue(tile("Water Works"))).toBe(75);
    expect(mortgageValue(tile("Royal Heights"))).toBe(200);
  });

  it("is a whole number for every ownable tile", () => {
    for (const tile of BOARD.filter(isOwnable)) expect(Number.isInteger(mortgageValue(tile))).toBe(true);
  });
});
