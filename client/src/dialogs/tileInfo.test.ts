import { describe, expect, it } from "vitest";
import { BOARD, DEFAULT_SETTINGS, createGame, isOwnable, tileNamed, type GameState, type OwnableTile } from "@game/shared";
import { currentRentRow, rentRows, tileExplanation, tileFacts, tileFootnote } from "./tileInfo.js";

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

describe("tileFacts", () => {
  const base = createGame({
    players: [
      { id: "a", name: "Ann", color: "#f00" },
      { id: "b", name: "Bob", color: "#00f" },
    ],
    seed: "facts",
  });

  /** `base` with tiles owned by `owner`, optionally with buildings or mortgaged. */
  const owning = (owner: string, names: string[], change: { buildings?: number; mortgaged?: boolean } = {}): GameState => {
    const properties = { ...base.properties };
    for (const name of names) {
      properties[tileNamed(name)] = { owner, buildings: change.buildings ?? 0, mortgaged: change.mortgaged ?? false };
    }
    return { ...base, properties };
  };
  const facts = (view: GameState, name: string) =>
    Object.fromEntries(tileFacts(view, tile(name)).map((row) => [row.label, row.value]));

  it("shows an unowned tile as for sale, with its mortgage value", () => {
    expect(facts(base, "Mudbrook")).toEqual({ Owner: "Nobody: for sale", "Mortgage value": "$30" });
  });

  it("shows the owner in their colour and the base rent", () => {
    const rows = tileFacts(owning("a", ["Mudbrook"]), tile("Mudbrook"));
    expect(rows[0]).toEqual({ label: "Owner", value: "Ann", color: "#f00" });
    expect(facts(owning("a", ["Mudbrook"]), "Mudbrook")["Rent now"]).toBe("$2");
  });

  it("says what stands on an owned property", () => {
    expect(facts(owning("a", ["Mudbrook"]), "Mudbrook").Buildings).toBe("No houses");
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 1 }), "Mudbrook").Buildings).toBe("1 house");
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 3 }), "Mudbrook").Buildings).toBe("3 houses");
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 5 }), "Mudbrook").Buildings).toBe("A hotel");
    expect(facts(owning("a", ["North Station"]), "North Station")).not.toHaveProperty("Buildings");
  });

  it("explains doubled rent for a whole colour set", () => {
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"]), "Mudbrook")["Rent now"]).toBe("$4 (whole colour set: doubled)");
  });

  it("shows rent with houses or a hotel", () => {
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 2 }), "Mudbrook")["Rent now"]).toBe(
      "$30 (with 2 houses)",
    );
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 1 }), "Mudbrook")["Rent now"]).toBe(
      "$10 (with 1 house)",
    );
    expect(facts(owning("a", ["Mudbrook", "Clayton Row"], { buildings: 5 }), "Mudbrook")["Rent now"]).toBe(
      "$250 (with a hotel)",
    );
  });

  it("counts the owner's stations", () => {
    expect(facts(owning("b", ["North Station"]), "North Station")["Rent now"]).toBe("$25 (1 station owned)");
    expect(facts(owning("b", ["North Station", "East Station", "West Station"]), "North Station")["Rent now"]).toBe(
      "$100 (3 stations owned)",
    );
  });

  it("explains utility rent with the dice", () => {
    expect(facts(owning("b", ["Water Works"]), "Water Works")["Rent now"]).toBe("4 × dice total (1 utility owned)");
    expect(facts(owning("b", ["Water Works", "Power Company"]), "Water Works")["Rent now"]).toBe(
      "10 × dice total (both utilities owned)",
    );
  });

  it("shows no rent on a mortgaged tile", () => {
    const view = owning("a", ["Mudbrook"], { mortgaged: true });
    expect(facts(view, "Mudbrook")).toMatchObject({ "Rent now": "None: it's mortgaged", "Mortgage value": "$30 (mortgaged)" });
  });

  it("shows no rent while the owner is in jail only when that setting is off", () => {
    const view = owning("a", ["Mudbrook"]);
    const jailed = { ...view, players: view.players.map((p) => (p.id === "a" ? { ...p, inJail: true } : p)) };
    expect(facts(jailed, "Mudbrook")["Rent now"]).toBe("$2");
    const noRentInJail = { ...jailed, settings: { ...jailed.settings, collectRentInJail: false } };
    expect(facts(noRentInJail, "Mudbrook")["Rent now"]).toBe("None while Ann is in jail");
  });
});

describe("tileExplanation", () => {
  const game = createGame({
    players: [
      { id: "a", name: "Ann", color: "#f00" },
      { id: "b", name: "Bob", color: "#00f" },
    ],
    seed: "explain",
  });
  const explain = (name: string, view: GameState = game) => tileExplanation(BOARD[tileNamed(name)]!, view);
  const withPot = { ...game, settings: { ...game.settings, holidayPot: true }, holidayPot: 350 };

  it("explains every tile that can't be owned", () => {
    expect(explain("Start")).toBe("Collect $200 every time you pass or land on Start.");
    expect(explain("Jail")).toContain("pay the $50 fine");
    expect(explain("Jail")).toContain("After 3 failed rolls");
    expect(explain("Go to Jail")).toContain("Go straight to jail");
    expect(explain("Income Tax")).toBe("Pay $200 to the bank.");
    expect(tileExplanation(BOARD.find((t) => t.type === "chance")!, game)).toBe("Draw a Surprise card and do what it says.");
    expect(tileExplanation(BOARD.find((t) => t.type === "chest")!, game)).toBe("Draw a Treasure card and do what it says.");
  });

  it("follows the Holiday pot setting", () => {
    expect(explain("Holiday")).toBe("A free rest: nothing happens here.");
    expect(explain("Holiday", withPot)).toContain("It holds $350 now.");
    expect(explain("Income Tax", withPot)).toBe("Pay $200 into the Holiday pot.");
  });
});

describe("currentRentRow", () => {
  const base = createGame({
    players: [
      { id: "a", name: "Ann", color: "#f00" },
      { id: "b", name: "Bob", color: "#00f" },
    ],
    seed: "rent-row",
  });
  const owning = (names: string[], buildings = 0, mortgaged = false): GameState => {
    const properties = { ...base.properties };
    for (const name of names) properties[tileNamed(name)] = { owner: "a", buildings, mortgaged };
    return { ...base, properties };
  };
  /** The label of the highlighted row. */
  const now = (view: GameState, name: string) => {
    const row = currentRentRow(view, tile(name));
    return row === null ? null : rentRows(tile(name), view.settings)[row]?.label;
  };

  it("points at the row the engine charges", () => {
    expect(now(owning(["Mudbrook"]), "Mudbrook")).toBe("Rent");
    expect(now(owning(["Mudbrook", "Clayton Row"]), "Mudbrook")).toBe("With the whole colour set");
    expect(now(owning(["Mudbrook", "Clayton Row"], 2), "Mudbrook")).toBe("With 2 houses");
    expect(now(owning(["Mudbrook", "Clayton Row"], 5), "Mudbrook")).toBe("With a hotel");
    expect(now(owning(["North Station", "South Station"]), "North Station")).toBe("2 stations owned");
    expect(now(owning(["Water Works"]), "Water Works")).toBe("1 utility owned");
  });

  it("matches the rent table without the full-set row when that setting is off", () => {
    const view = { ...owning(["Mudbrook", "Clayton Row"], 1), settings: { ...base.settings, doubleRentOnFullSet: false } };
    expect(now(view, "Mudbrook")).toBe("With 1 house");
  });

  it("points nowhere when nobody owns it or it is mortgaged", () => {
    expect(now(base, "Mudbrook")).toBeNull();
    expect(now(owning(["Mudbrook"], 0, true), "Mudbrook")).toBeNull();
  });
});
