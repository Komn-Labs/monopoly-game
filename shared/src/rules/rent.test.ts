import { describe, expect, it } from "vitest";
import { BOARD, rentFor, type DiceRoll, type GameState, type OwnableTile } from "../index.js";
import { newGame, play, withRolls } from "../testUtils.js";

const MUDBROOK = 1; // brown, with Clayton Row
const CLAYTON_ROW = 3; // brown, rent [4, 20, 60, 180, 320, 450]
const STATIONS = [5, 15, 25, 35];
const NORTH_STATION = 5;
const POWER_COMPANY = 12;
const WATER_WORKS = 28;

function own(game: GameState, owner: string, ...tiles: number[]): GameState {
  for (const tile of tiles) game.properties[tile]!.owner = owner;
  return game;
}

/** p1 stands on `from` and rolls `dice`. */
function p1Rolls(game: GameState, from: number, dice: DiceRoll) {
  game.players[0]!.position = from;
  return play(withRolls(game, dice), "roll");
}

/** p1 rolls [1, 2] from Start onto Clayton Row. */
const landOnClaytonRow = (game: GameState) => p1Rolls(game, 0, [1, 2]);

const cash = (state: GameState) => state.players.map((p) => p.cash);

describe("property rent", () => {
  it("pays the base rent to the owner", () => {
    const { state, events } = landOnClaytonRow(own(newGame(3), "p2", CLAYTON_ROW));

    expect(cash(state)).toEqual([1496, 1504, 1500]);
    expect(events.at(-1)).toEqual({
      type: "payment",
      from: "p1",
      to: "p2",
      amount: 4,
      reason: "rent",
      tileIndex: CLAYTON_ROW,
    });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("is doubled when the owner has the whole colour group", () => {
    const { state } = landOnClaytonRow(own(newGame(3), "p2", MUDBROOK, CLAYTON_ROW));

    expect(cash(state)).toEqual([1492, 1508, 1500]);
  });

  it("isn't doubled when that setting is off", () => {
    const game = own(newGame(3, { doubleRentOnFullSet: false }), "p2", MUDBROOK, CLAYTON_ROW);

    expect(cash(landOnClaytonRow(game).state)).toEqual([1496, 1504, 1500]);
  });

  it("is still doubled when another tile in the group is mortgaged", () => {
    const game = own(newGame(3), "p2", MUDBROOK, CLAYTON_ROW);
    game.properties[MUDBROOK]!.mortgaged = true;

    expect(cash(landOnClaytonRow(game).state)).toEqual([1492, 1508, 1500]);
  });

  it.each([
    [1, 20],
    [2, 60],
    [3, 180],
    [4, 320],
    [5, 450], // hotel
  ])("with %i buildings is %i", (buildings, rent) => {
    const game = own(newGame(3), "p2", MUDBROOK, CLAYTON_ROW);
    game.properties[CLAYTON_ROW]!.buildings = buildings;

    expect(cash(landOnClaytonRow(game).state)).toEqual([1500 - rent, 1500 + rent, 1500]);
  });

  it("isn't charged on a mortgaged tile", () => {
    const game = own(newGame(3), "p2", CLAYTON_ROW);
    game.properties[CLAYTON_ROW]!.mortgaged = true;
    const { state, events } = landOnClaytonRow(game);

    expect(cash(state)).toEqual([1500, 1500, 1500]);
    expect(events.at(-1)).toEqual({
      type: "rentWaived",
      playerId: "p1",
      ownerId: "p2",
      tileIndex: CLAYTON_ROW,
      reason: "mortgaged",
    });
  });

  it("is still charged when the owner is in jail (default setting)", () => {
    const game = own(newGame(3), "p2", CLAYTON_ROW);
    game.players[1]!.inJail = true;

    expect(cash(landOnClaytonRow(game).state)).toEqual([1496, 1504, 1500]);
  });

  it("isn't charged when the owner is in jail and that setting is off", () => {
    const game = own(newGame(3, { collectRentInJail: false }), "p2", CLAYTON_ROW);
    game.players[1]!.inJail = true;
    const { state, events } = landOnClaytonRow(game);

    expect(cash(state)).toEqual([1500, 1500, 1500]);
    expect(events.at(-1)).toMatchObject({ type: "rentWaived", reason: "ownerInJail" });
  });

  it("isn't charged on your own tile", () => {
    const { state, events } = landOnClaytonRow(own(newGame(3), "p1", CLAYTON_ROW));

    expect(cash(state)).toEqual([1500, 1500, 1500]);
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved"]);
  });

  it("can take the payer below $0 (debts are settled in Phase 5)", () => {
    const game = own(newGame(3), "p2", CLAYTON_ROW);
    game.players[0]!.cash = 3;

    expect(cash(landOnClaytonRow(game).state)).toEqual([-1, 1504, 1500]);
  });
});

describe("station rent", () => {
  it.each([
    [1, 25],
    [2, 50],
    [3, 100],
    [4, 200],
  ])("with %i stations owned is %i", (count, rent) => {
    const game = own(newGame(3), "p2", ...STATIONS.slice(0, count));
    const { state } = p1Rolls(game, 0, [2, 3]);

    expect(state.players[0]!.position).toBe(NORTH_STATION);
    expect(cash(state)).toEqual([1500 - rent, 1500 + rent, 1500]);
  });

  it("counts only the owner's stations", () => {
    const game = own(own(newGame(3), "p2", NORTH_STATION), "p3", 15, 25, 35);

    expect(cash(p1Rolls(game, 0, [2, 3]).state)).toEqual([1475, 1525, 1500]);
  });
});

describe("utility rent", () => {
  it("is 4× the dice with one utility", () => {
    const { state } = p1Rolls(own(newGame(3), "p2", POWER_COMPANY), 5, [3, 4]);

    expect(state.players[0]!.position).toBe(POWER_COMPANY);
    expect(cash(state)).toEqual([1500 - 28, 1500 + 28, 1500]);
  });

  it("is 10× the dice with both utilities", () => {
    const { state } = p1Rolls(own(newGame(3), "p2", POWER_COMPANY, WATER_WORKS), 5, [3, 4]);

    expect(cash(state)).toEqual([1500 - 70, 1500 + 70, 1500]);
  });

  it("uses the roll that brought the player there, doubles included", () => {
    const { state } = p1Rolls(own(newGame(3), "p2", POWER_COMPANY), 6, [3, 3]);

    expect(cash(state)).toEqual([1500 - 24, 1500 + 24, 1500]);
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
  });
});

describe("rentFor", () => {
  it("is 0 for unowned tiles", () => {
    expect(rentFor(newGame(3), BOARD[CLAYTON_ROW] as OwnableTile)).toBe(0);
  });
});
