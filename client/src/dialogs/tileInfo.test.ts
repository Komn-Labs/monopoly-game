import { describe, expect, it } from "vitest";
import { BOARD, DEFAULT_SETTINGS, isOwnable, tileNamed, type OwnableTile } from "@game/shared";
import { rentRows, tileFootnote } from "./tileInfo.js";

const tile = (name: string): OwnableTile => {
  const found = BOARD[tileNamed(name)];
  if (!found || !isOwnable(found)) throw new Error(`${name} can't be owned`);
  return found;
};

describe("rentRows", () => {
  it("lists a property's rent, full-set rent, houses and hotel", () => {
    expect(rentRows(tile("Mudbrook"), DEFAULT_SETTINGS)).toEqual([
      { label: "Rent", value: "$2" },
      { label: "With the whole colour set", value: "$4" },
      { label: "With 1 house", value: "$10" },
      { label: "With 2 houses", value: "$30" },
      { label: "With 3 houses", value: "$90" },
      { label: "With 4 houses", value: "$160" },
      { label: "With a hotel", value: "$250" },
    ]);
  });

  it("leaves out the full-set row when that setting is off", () => {
    const rows = rentRows(tile("Mudbrook"), { ...DEFAULT_SETTINGS, doubleRentOnFullSet: false });
    expect(rows.map((r) => r.label)).not.toContain("With the whole colour set");
    expect(rows).toHaveLength(6);
  });

  it("lists station rent by how many stations the owner has", () => {
    expect(rentRows(tile("North Station"), DEFAULT_SETTINGS)).toEqual([
      { label: "1 station owned", value: "$25" },
      { label: "2 stations owned", value: "$50" },
      { label: "3 stations owned", value: "$100" },
      { label: "4 stations owned", value: "$200" },
    ]);
  });

  it("explains utility rent with the dice", () => {
    expect(rentRows(tile("Water Works"), DEFAULT_SETTINGS)).toEqual([
      { label: "1 utility owned", value: "4 × dice total" },
      { label: "Both utilities owned", value: "10 × dice total" },
    ]);
  });
});

describe("tileFootnote", () => {
  it("gives the house cost for properties only", () => {
    expect(tileFootnote(tile("Royal Heights"))).toBe("Houses and hotels cost $200 each");
    expect(tileFootnote(tile("North Station"))).toBeNull();
  });
});
