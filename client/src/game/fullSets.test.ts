import { describe, expect, it } from "vitest";
import { createGame, tileNamed, type GameState } from "@game/shared";
import { fullSets, newFullSets } from "./fullSets.js";

const players = [
  { id: "r", name: "Red", color: "#f00" },
  { id: "b", name: "Blue", color: "#00f" },
];

function owning(owners: Record<string, string>): GameState {
  const state = createGame({ players, seed: "sets" });
  for (const [name, owner] of Object.entries(owners)) {
    state.properties[tileNamed(name)] = { owner, buildings: 0, mortgaged: false };
  }
  return state;
}

describe("fullSets", () => {
  it("lists each whole colour set with its owner", () => {
    const state = owning({ Mudbrook: "r", "Clayton Row": "r", "Royal Heights": "b", "Sapphire Bay": "b", Seabreeze: "r" });
    expect([...fullSets(state)].sort()).toEqual(["brown:r", "darkBlue:b"]);
  });

  it("ignores split sets and stations", () => {
    const state = owning({ Mudbrook: "r", "Clayton Row": "b", "North Station": "r", "East Station": "r" });
    expect(fullSets(state).size).toBe(0);
  });

  it("counts mortgaged tiles, as rent does", () => {
    const state = owning({ Mudbrook: "r", "Clayton Row": "r" });
    state.properties[tileNamed("Mudbrook")]!.mortgaged = true;
    expect([...fullSets(state)]).toEqual(["brown:r"]);
  });
});

describe("newFullSets", () => {
  it("finds the sets completed (or taken over) since before", () => {
    expect(newFullSets(new Set(["brown:r"]), new Set(["brown:r", "orange:b"]))).toEqual(["orange:b"]);
    expect(newFullSets(new Set(["brown:r"]), new Set(["brown:b"]))).toEqual(["brown:b"]);
    expect(newFullSets(new Set(["brown:r"]), new Set())).toEqual([]);
  });
});
