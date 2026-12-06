import { describe, expect, it } from "vitest";
import { BOARD, HOTEL, tileNamed } from "@game/shared";
import { propertyStatus, tileCaption, tileIcon } from "./theme.js";

describe("tile icons and captions", () => {
  const tile = (name: string) => BOARD[tileNamed(name)]!;

  it("tells the two taxes apart", () => {
    expect(tileIcon(tile("Income Tax"))).not.toBe(tileIcon(tile("Luxury Tax")));
    expect(tileCaption(tile("Income Tax"))).toBe("$200 or 10%");
    expect(tileCaption(tile("Luxury Tax"))).toBe("Pay $100");
  });

  it("shows both Start bonuses", () => {
    expect(tileCaption(tile("Start"))).toBe("Pass $200 · Land $300");
  });
});

describe("propertyStatus", () => {
  const property = (buildings: number, mortgaged = false) => ({ owner: "a", buildings, mortgaged });

  it("says what stands on a tile", () => {
    expect(propertyStatus(property(1))).toBe("1 house");
    expect(propertyStatus(property(4))).toBe("4 houses");
    expect(propertyStatus(property(HOTEL))).toBe("a hotel");
    expect(propertyStatus(property(0, true))).toBe("mortgaged");
  });

  it("says nothing for a bare tile or no tile", () => {
    expect(propertyStatus(property(0))).toBeNull();
    expect(propertyStatus(undefined)).toBeNull();
  });
});
