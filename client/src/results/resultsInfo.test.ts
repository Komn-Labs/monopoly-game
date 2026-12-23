import { describe, expect, it } from "vitest";
import { applyAction, createGame, tileNamed, turnLimit, type GameState } from "@game/shared";
import { chanceLines, endedAtTurnLimit, endedByBotsAlone, holdings, labelRows, moneyRows, nearestPoint, percent, placeRows } from "./resultsInfo.js";

const players = [
  { id: "r", name: "Red", color: "#f00" },
  { id: "b", name: "Blue", color: "#00f" },
  { id: "g", name: "Green", color: "#0f0" },
];
const declare = (state: GameState, id: string) => {
  const result = applyAction(state, id, { type: "declareBankruptcy" });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};
/** Red goes out first, then Blue: Green wins. */
const finished = () => declare(declare(createGame({ players, seed: "end" }), "r"), "b");

/** Everyone is still in when the last turn ends: Blue is the richest. */
const endedByLimit = () => {
  const game = createGame({ players, seed: "end" });
  game.turn = { ...game.turn, number: turnLimit(game), stage: { type: "awaitingEndTurn" } };
  game.players[1]!.cash += 300;
  game.players[2]!.cash += 100;
  const result = applyAction(game, "r", { type: "endTurn" });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};

describe("a game that ends at the turn limit", () => {
  it("is told apart from a win by the last player left", () => {
    expect(endedAtTurnLimit(endedByLimit())).toBe(true);
    expect(endedAtTurnLimit(finished())).toBe(false);
    expect(endedAtTurnLimit(createGame({ players, seed: "end" }))).toBe(false);
  });

  it("shows what everyone still in the game holds, not bankrupt", () => {
    const rows = moneyRows(endedByLimit());

    expect(rows.map((r) => [r.name, r.held?.total])).toEqual([
      ["Blue", 1800],
      ["Green", 1600],
      ["Red", 1500],
    ]);
  });

  it("shows only the winner's holdings after the last player left a game", () => {
    expect(moneyRows(finished()).map((r) => [r.name, r.held === null ? "bankrupt" : r.held.total])).toEqual([
      ["Green", 1500],
      ["Blue", "bankrupt"],
      ["Red", "bankrupt"],
    ]);
  });

  it("places the richest first, then the others by wealth", () => {
    expect(placeRows(endedByLimit()).map((r) => [r.place, r.name, r.winner])).toEqual([
      ["1st", "Blue", true],
      ["2nd", "Green", false],
      ["3rd", "Red", false],
    ]);
  });
});

describe("placeRows", () => {
  it("lists the winner first and the first to go out last", () => {
    expect(placeRows(finished()).map((r) => [r.place, r.name, r.winner])).toEqual([
      ["1st", "Green", true],
      ["2nd", "Blue", false],
      ["3rd", "Red", false],
    ]);
  });

  it("is empty while the game goes on", () => {
    expect(placeRows(createGame({ players, seed: "end" }))).toEqual([]);
  });
});

describe("holdings", () => {
  it("counts cash, tiles, houses, hotels and total value", () => {
    const game = createGame({ players, seed: "end" });
    const [a, b] = [tileNamed("Mudbrook"), tileNamed("Clayton Row")];
    game.properties[a] = { owner: "r", buildings: 3, mortgaged: false };
    game.properties[b] = { owner: "r", buildings: 5, mortgaged: false };

    expect(holdings(game, "r")).toEqual({
      cash: 1500,
      tiles: [
        { index: a, name: "Mudbrook", buildings: 3, mortgaged: false },
        { index: b, name: "Clayton Row", buildings: 5, mortgaged: false },
      ],
      houses: 3,
      hotels: 1,
      total: 1500 + 130 + 8 * 50,
    });
  });

  it("shows cash below 0 for a player who owes", () => {
    const game = createGame({ players, seed: "end" });
    game.players[0]!.cash = 0;
    game.debts = [{ from: "r", to: "bank", amount: 40, reason: "card" }];

    expect(holdings(game, "r")).toMatchObject({ cash: -40, total: -40 });
  });
});

describe("chanceLines", () => {
  it("has a line per player, each looking different", () => {
    const lines = chanceLines(finished());

    expect(lines.map((l) => l.name)).toEqual(["Red", "Blue", "Green"]);
    expect(new Set(lines.map((l) => l.dash)).size).toBe(3);
  });

  it("ends a bankrupt player's line where it drops to 0, and runs the winner's to 1", () => {
    const [red, blue, green] = chanceLines(finished());

    expect(red!.chances).toEqual([1 / 3, 0]);
    expect(blue!.chances).toEqual([1 / 3, 0.5, 0]);
    expect(green!.chances).toEqual([1 / 3, 0.5, 1]);
  });
});

describe("reading the graph", () => {
  it("picks the point nearest a turn, the later of two on the same turn", () => {
    const state = finished(); // turns 1, 2, 2

    expect(nearestPoint(state, 1.2)).toBe(0);
    expect(nearestPoint(state, 2)).toBe(2);
    expect(nearestPoint(state, 99)).toBe(2);
  });

  it("words a chance as a whole percent", () => {
    expect([percent(0), percent(1 / 3), percent(1)]).toEqual(["0%", "33%", "100%"]);
  });
});

describe("labelRows", () => {
  it("lifts a name that would cover one already placed", () => {
    const at = (x: number) => ({ x, width: 40 });

    expect(labelRows([at(100), at(120), at(130), at(200)])).toEqual([0, 1, 2, 0]);
  });
});

describe("a game ended because only bots were left", () => {
  const botPlayers = [{ ...players[0]! }, { ...players[1]!, bot: true as const }, { ...players[2]!, bot: true as const }];
  it("says so, and is not the turn limit", () => {
    const game = createGame({ players: botPlayers, seed: "bots-end" });
    const done = declare(game, "r");
    expect(done.status).toBe("finished");
    expect(endedByBotsAlone(done)).toBe(true);
    expect(endedAtTurnLimit(done)).toBe(false);
    expect(endedByBotsAlone(finished())).toBe(false);
    expect(endedAtTurnLimit(endedByLimit())).toBe(true);
  });
});
