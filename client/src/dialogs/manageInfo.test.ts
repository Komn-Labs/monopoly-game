import { describe, expect, it } from "vitest";
import { HOTEL, createGame, groupTiles, tileNamed, type GameState } from "@game/shared";
import { buildingsText, manageGroups, manageRow } from "./manageInfo.js";

const players = [
  { id: "r", name: "Red", color: "#f00" },
  { id: "b", name: "Blue", color: "#00f" },
];

/** Red's turn, done moving. `owned` tiles belong to Red. */
function game(owned: string[], setup?: (state: GameState) => void): GameState {
  const state = createGame({ players, seed: "manage" });
  state.turn.stage = { type: "awaitingEndTurn" };
  for (const name of owned) state.properties[tileNamed(name)] = { owner: "r", buildings: 0, mortgaged: false };
  setup?.(state);
  return state;
}

const BROWN = ["Mudbrook", "Clayton Row"];
const row = (state: GameState, name: string) =>
  manageGroups(state, "r")
    .flatMap((g) => g.rows)
    .find((r) => r.name === name)!;
const buttons = (state: GameState, name: string) =>
  row(state, name).buttons.map((b) => `${b.label}${b.enabled ? "" : " (off)"}`);

describe("buildingsText", () => {
  it("counts houses, or says hotel", () => {
    expect([0, 1, 2, 4, HOTEL].map((buildings) => buildingsText(buildings, game([])))).toEqual(["No houses", "1 house", "2 houses", "4 houses", "Hotel"]);
  });
});

describe("manageGroups", () => {
  it("groups the player's tiles: colour sets in board order, then stations, then utilities", () => {
    const state = game(["Water Works", "North Station", "Royal Heights", ...BROWN]);

    expect(manageGroups(state, "r").map((g) => [g.title, g.rows.map((r) => r.name)])).toEqual([
      ["Brown set", ["Mudbrook", "Clayton Row"]],
      ["Dark blue set", ["Royal Heights"]],
      ["Stations", ["North Station"]],
      ["Utilities", ["Water Works"]],
    ]);
    expect(manageGroups(state, "b")).toEqual([]);
  });

  it("says which sets are whole, and what stands on each tile", () => {
    const state = game(["North Station", "Royal Heights", ...BROWN], (s) => {
      s.properties[tileNamed("Mudbrook")]!.buildings = 2;
    });

    expect(manageGroups(state, "r").map((g) => [g.group, g.complete, g.rows.map((r) => r.buildings)])).toEqual([
      ["brown", true, [2, 0]],
      ["darkBlue", false, [0]],
      [null, false, [0]],
    ]);
  });

  it("offers building on a whole set, with the engine's prices", () => {
    const state = game(BROWN);

    expect(buttons(state, "Mudbrook")).toEqual(["Build house $50", "Sell house +$25 (off)", "Mortgage +$30"]);
    expect(row(state, "Mudbrook")).toMatchObject({ status: "No houses", hint: null });
  });

  it("explains why building doesn't work, in the engine's words", () => {
    const state = game(["Mudbrook"]);

    expect(row(state, "Mudbrook").hint).toBe("To build on Mudbrook you need its whole set: you don't own Clayton Row");
    const build = row(state, "Mudbrook").buttons[0]!;
    expect(build).toMatchObject({ enabled: false, action: { type: "build", tileIndex: tileNamed("Mudbrook") } });
    expect(build.reason).toBe(row(state, "Mudbrook").hint);
  });

  it("follows even building and names the hotel", () => {
    const state = game(BROWN, (s) => {
      s.properties[tileNamed("Mudbrook")]!.buildings = 4;
      s.properties[tileNamed("Clayton Row")]!.buildings = 3;
    });

    expect(buttons(state, "Mudbrook")).toEqual(["Build hotel $50 (off)", "Sell house +$25", "Mortgage +$30 (off)"]);
    expect(row(state, "Mudbrook").hint).toBe("Build on Clayton Row first: houses go up evenly across a set");
    expect(buttons(state, "Clayton Row")).toEqual(["Build house $50", "Sell house +$25 (off)", "Mortgage +$35 (off)"]);
    expect(row(state, "Clayton Row").hint).toBe(
      "Sell the houses on Mudbrook and Clayton Row first: a set with buildings can't be mortgaged",
    );
  });

  it("shows a hotel and selling it", () => {
    const state = game(BROWN, (s) => {
      for (const index of groupTiles("brown")) s.properties[index]!.buildings = HOTEL;
    });

    expect(row(state, "Mudbrook").status).toBe("Hotel");
    expect(buttons(state, "Mudbrook")).toEqual(["Build house $50 (off)", "Sell hotel +$25", "Mortgage +$30 (off)"]);
  });

  it("offers unmortgaging a mortgaged tile, and says when the cash is short", () => {
    const state = game(["North Station"], (s) => {
      s.properties[tileNamed("North Station")]!.mortgaged = true;
      s.players[0]!.cash = 100;
    });

    expect(row(state, "North Station")).toMatchObject({
      status: "Mortgaged",
      mortgaged: true,
      hint: "You need $110 to unmortgage North Station and you have $100",
    });
    expect(buttons(state, "North Station")).toEqual(["Unmortgage $110 (off)"]);
  });

  it("turns every button off when it isn't the player's moment", () => {
    const state = game(BROWN, (s) => (s.turn.stage = { type: "awaitingBuyDecision", tileIndex: tileNamed("Rosewood") }));

    expect(manageGroups(state, "r").flatMap((g) => g.rows.flatMap((r) => r.buttons)).some((b) => b.enabled)).toBe(false);
  });
});

describe("manageRow", () => {
  it("gives one tile's status and buttons, the same as in the dialog", () => {
    const state = game(BROWN, (s) => (s.properties[tileNamed("Mudbrook")]!.buildings = 1));

    expect(manageRow(state, "r", tileNamed("Clayton Row"))).toEqual(row(state, "Clayton Row"));
    expect(manageRow(state, "r", tileNamed("Clayton Row"))?.buttons.map((b) => b.label)).toEqual([
      "Build house $50",
      "Sell house +$25",
      "Mortgage +$35",
    ]);
  });

  it("is null for someone else's tile, an unowned tile or a tile nobody can own", () => {
    const state = game(BROWN);

    expect(manageRow(state, "b", tileNamed("Mudbrook"))).toBeNull();
    expect(manageRow(state, "r", tileNamed("Rosewood"))).toBeNull();
    expect(manageRow(state, "r", tileNamed("Start"))).toBeNull();
  });
});
