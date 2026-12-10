import { describe, expect, it } from "vitest";
import { createGame } from "@game/shared";
import { formatChange, formatMoney } from "../game/format.js";
import { balance, playerBadges } from "./playerSummary.js";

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
    expect(playerBadges(game, ann)).toEqual([]);
  });

  it("shows the next jail attempt", () => {
    expect(playerBadges(game, { ...ann, inJail: true, jailTurns: 0 })).toEqual(["In jail · attempt 1 of 3"]);
    expect(playerBadges(game, { ...ann, inJail: true, jailTurns: 2 })).toEqual(["In jail · attempt 3 of 3"]);
    expect(playerBadges(game, { ...ann, inJail: true, jailTurns: 3 })).toEqual(["In jail · fine to pay"]);
  });

  it("says who is on holiday", () => {
    expect(playerBadges(game, { ...ann, onHoliday: true })).toEqual(["On holiday · misses next turn"]);
  });

  it("counts held jail cards", () => {
    expect(playerBadges(game, { ...ann, jailCards: ["chance"] })).toEqual(["1 jail card"]);
    expect(playerBadges(game, { ...ann, inJail: true, jailCards: ["chance", "chest"] })).toEqual([
      "In jail · attempt 1 of 3",
      "2 jail cards",
    ]);
  });

  it("shows only Bankrupt for a bankrupt player", () => {
    expect(playerBadges(game, { ...ann, bankrupt: true, inJail: true })).toEqual(["Bankrupt"]);
  });
});

describe("a player who owes", () => {
  const owing = {
    ...game,
    players: game.players.map((p) => (p.id === "a" ? { ...p, cash: 0 } : p)),
    debts: [
      { from: "a", to: "b", amount: 20, reason: "card" as const },
      { from: "a", to: "bank", amount: 100, reason: "tax" as const },
      { from: "a", to: "b", amount: 10, reason: "rent" as const },
    ],
  };

  it("shows money below $0", () => {
    expect(balance(owing, owing.players[0]!)).toBe(-130);
    expect(balance(owing, owing.players[1]!)).toBe(1500);
  });

  it("says how much and to whom, adding up debts to the same one", () => {
    expect(playerBadges(owing, owing.players[0]!)).toEqual(["Owes $30 to Bob and $100 to the bank"]);
    expect(playerBadges(owing, owing.players[1]!)).toEqual([]);
  });
});

describe("a player the server took out of an online game", () => {
  it("says why instead of Bankrupt", () => {
    for (const [removed, badge] of [
      ["left", "Left the game"],
      ["disconnected", "Removed · didn't come back"],
      ["idle", "Removed · didn't play"],
      ["kicked", "Kicked out"],
    ] as const) {
      expect(playerBadges(game, { ...ann, bankrupt: true, removed })).toEqual([badge]);
    }
    expect(playerBadges(game, { ...ann, bankrupt: true })).toEqual(["Bankrupt"]);
  });
});
