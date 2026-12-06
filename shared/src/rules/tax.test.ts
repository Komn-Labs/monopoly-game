import { describe, expect, it } from "vitest";
import type { DiceRoll, GameState } from "../index.js";
import { newGame, play, withRolls } from "../testUtils.js";

const INCOME_TAX = 4;
const HOLIDAY = 20;
const LUXURY_TAX = 38;

function p1Rolls(game: GameState, from: number, dice: DiceRoll) {
  game.players[0]!.position = from;
  return play(withRolls(game, dice), "roll");
}

describe("tax tiles", () => {
  it("Income Tax takes $200 to the bank", () => {
    const { state, events } = p1Rolls(newGame(3), 0, [1, 3]);

    expect(state.players[0]).toMatchObject({ position: INCOME_TAX, cash: 1300 });
    expect(state.holidayPot).toBe(0);
    expect(events.at(-1)).toEqual({
      type: "payment",
      from: "p1",
      to: "bank",
      amount: 200,
      reason: "tax",
      tileIndex: INCOME_TAX,
    });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("Luxury Tax takes $100", () => {
    const { state } = p1Rolls(newGame(3), 35, [1, 2]);

    expect(state.players[0]).toMatchObject({ position: LUXURY_TAX, cash: 1400 });
  });

  it("goes into the Holiday pot when that setting is on", () => {
    const { state, events } = p1Rolls(newGame(3, { holidayPot: true }), 0, [1, 3]);

    expect(state.players[0]!.cash).toBe(1300);
    expect(state.holidayPot).toBe(200);
    expect(events.at(-1)).toMatchObject({ type: "payment", to: "pot", amount: 200 });
  });

  it("can take the player below $0 (debts are settled in Phase 5)", () => {
    const game = newGame(3);
    game.players[0]!.cash = 150;

    expect(p1Rolls(game, 0, [1, 3]).state.players[0]!.cash).toBe(-50);
  });
});

describe("the Holiday tile", () => {
  it("pays out the whole pot when that setting is on", () => {
    const game = newGame(3, { holidayPot: true });
    game.holidayPot = 350;
    const { state, events } = p1Rolls(game, 15, [2, 3]);

    expect(state.players[0]).toMatchObject({ position: HOLIDAY, cash: 1850 });
    expect(state.holidayPot).toBe(0);
    expect(events.at(-1)).toEqual({
      type: "payment",
      from: "pot",
      to: "p1",
      amount: 350,
      reason: "holidayPot",
      tileIndex: HOLIDAY,
    });
  });

  it("does nothing when that setting is off", () => {
    const game = newGame(3);
    game.holidayPot = 350;
    const { state, events } = p1Rolls(game, 15, [2, 3]);

    expect(state.players[0]!.cash).toBe(1500);
    expect(state.holidayPot).toBe(350);
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved"]);
  });

  it("does nothing when the pot is empty", () => {
    const { events } = p1Rolls(newGame(3, { holidayPot: true }), 15, [2, 3]);

    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved"]);
  });

  it("collects what earlier players paid in", () => {
    // p1 pays Income Tax into the pot; p2 then lands on Holiday.
    const game = newGame(3, { holidayPot: true });
    game.players[1]!.position = 15;
    const { state } = play(withRolls(game, [1, 3], [2, 3]), "roll", "endTurn", "roll");

    expect(state.players.map((p) => p.cash)).toEqual([1300, 1700, 1500]);
    expect(state.holidayPot).toBe(0);
  });
});
