import { describe, expect, it } from "vitest";
import { createGame, tileNamed, type GameState } from "@game/shared";
import { formatChange, formatMoney } from "../game/format.js";
import { playerBadges, propertyChips } from "./playerSummary.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "panel",
});
const ann = game.players[0]!;

describe("formatMoney", () => {
  it("adds thousands separators", () => {
    expect(formatMoney(1500)).toBe("$1,500");
    expect(formatMoney(60)).toBe("$60");
    expect(formatMoney(0)).toBe("$0");
  });

  it("puts the minus sign before the dollar", () => {
    expect(formatMoney(-40)).toBe("−$40");
    expect(formatMoney(-1250)).toBe("−$1,250");
  });

  it("signs changes", () => {
    expect(formatChange(200)).toBe("+$200");
    expect(formatChange(-14)).toBe("−$14");
  });
});

describe("playerBadges", () => {
  it("is empty for a player with nothing to report", () => {
    expect(playerBadges(ann)).toEqual([]);
  });

  it("shows the next jail attempt", () => {
    expect(playerBadges({ ...ann, inJail: true, jailTurns: 0 })).toEqual(["In jail · attempt 1 of 3"]);
    expect(playerBadges({ ...ann, inJail: true, jailTurns: 2 })).toEqual(["In jail · attempt 3 of 3"]);
  });

  it("says who is on holiday", () => {
    expect(playerBadges({ ...ann, onHoliday: true })).toEqual(["On holiday · misses next turn"]);
  });

  it("counts held jail cards", () => {
    expect(playerBadges({ ...ann, jailCards: ["chance"] })).toEqual(["1 jail card"]);
    expect(playerBadges({ ...ann, inJail: true, jailCards: ["chance", "chest"] })).toEqual([
      "In jail · attempt 1 of 3",
      "2 jail cards",
    ]);
  });

  it("shows only Bankrupt for a bankrupt player", () => {
    expect(playerBadges({ ...ann, bankrupt: true, inJail: true })).toEqual(["Bankrupt"]);
  });
});

describe("propertyChips", () => {
  const own = (state: GameState, owner: string, names: string[], mortgaged: string[] = []): GameState => {
    const properties = { ...state.properties };
    for (const name of names) {
      const index = tileNamed(name);
      properties[index] = { owner, buildings: 0, mortgaged: mortgaged.includes(name) };
    }
    return { ...state, properties };
  };

  it("lists only the player's tiles, in board order", () => {
    const view = own(own(game, "a", ["Royal Heights", "Mudbrook", "North Station"]), "b", ["Seabreeze"]);
    expect(propertyChips(view, "a").map((c) => c.name)).toEqual(["Mudbrook", "North Station", "Royal Heights"]);
    expect(propertyChips(view, "b").map((c) => c.name)).toEqual(["Seabreeze"]);
  });

  it("colours properties by group and gives stations and utilities an icon", () => {
    const [mud, station, water] = propertyChips(own(game, "a", ["Mudbrook", "North Station", "Water Works"]), "a");
    expect(mud).toMatchObject({ color: "#9a6538", icon: null });
    expect(station).toMatchObject({ color: null, icon: "🚆" });
    expect(water).toMatchObject({ color: null, icon: "💧" });
  });

  it("marks mortgaged tiles", () => {
    const chips = propertyChips(own(game, "a", ["Mudbrook", "Clayton Row"], ["Clayton Row"]), "a");
    expect(chips.map((c) => c.mortgaged)).toEqual([false, true]);
  });

  it("counts houses and hotels and says so in the tooltip", () => {
    const view = own(game, "a", ["Mudbrook", "Clayton Row", "North Station"], ["North Station"]);
    view.properties[tileNamed("Mudbrook")]!.buildings = 2;
    view.properties[tileNamed("Clayton Row")]!.buildings = 5;
    expect(propertyChips(view, "a").map((c) => [c.buildings, c.title])).toEqual([
      [2, "Mudbrook (2 houses)"],
      [5, "Clayton Row (a hotel)"],
      [0, "North Station (mortgaged)"],
    ]);
  });

  it("is empty when the player owns nothing", () => {
    expect(propertyChips(game, "a")).toEqual([]);
  });
});
