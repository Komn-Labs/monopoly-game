import { describe, expect, it } from "vitest";
import { BOARD, HOTEL, WORDS, tileNamed } from "@game/shared";
import { propertyStatus, tileCaption } from "./theme.js";

describe("tile captions", () => {
  const tile = (name: string) => BOARD[tileNamed(name)]!;

  it("tells the two taxes apart", () => {
    expect(tileCaption(tile("Income Tax"), WORDS.city)).toBe("$200 or 10%");
    expect(tileCaption(tile("Luxury Tax"), WORDS.city)).toBe("Pay $100");
  });

  it("shows both Start bonuses", () => {
    expect(tileCaption(tile("Start"), WORDS.city)).toBe("Pass $200 · Land $300");
  });
});

describe("propertyStatus", () => {
  const property = (buildings: number, mortgaged = false) => ({ owner: "a", buildings, mortgaged });

  it("says what stands on a tile", () => {
    expect(propertyStatus(property(1), WORDS.city)).toBe("1 house");
    expect(propertyStatus(property(4), WORDS.city)).toBe("4 houses");
    expect(propertyStatus(property(HOTEL), WORDS.city)).toBe("a hotel");
    expect(propertyStatus(property(0, true), WORDS.city)).toBe("mortgaged");
  });

  it("says nothing for a bare tile or no tile", () => {
    expect(propertyStatus(property(0), WORDS.city)).toBeNull();
    expect(propertyStatus(undefined, WORDS.city)).toBeNull();
  });
});
