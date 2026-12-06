import { describe, expect, it } from "vitest";
import { HOTEL } from "@game/shared";
import { propertyStatus } from "./theme.js";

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
