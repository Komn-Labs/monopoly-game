import { describe, expect, it } from "vitest";
import { applyAction, availableActions, percentTax, taxChoices, tileNamed, type DiceRoll, type GameState } from "../index.js";
import { atStage, newGame, play, turnActions, withRolls } from "../testUtils.js";

const INCOME_TAX = 4;
const HOLIDAY = 20;
const LUXURY_TAX = 38;

function p1Rolls(game: GameState, from: number, dice: DiceRoll) {
  game.players[0]!.position = from;
  return play(withRolls(game, dice), "roll");
}

/** p1 has just landed on Income Tax (from Start with 1 + 3), having received `income` this round. */
function onIncomeTax(income = 0, settings?: Parameters<typeof newGame>[1]) {
  const game = newGame(3, settings);
  game.players[0]!.incomeThisRound = income;
  return p1Rolls(game, 0, [1, 3]).state;
}

describe("Income Tax", () => {
  it("waits for the player to choose: $200 or 10% of their income this round", () => {
    const state = onIncomeTax(480);

    expect(state.players[0]).toMatchObject({ position: INCOME_TAX, cash: 1500 });
    expect(state.turn.stage).toEqual({ type: "awaitingTaxChoice", tileIndex: INCOME_TAX });
    expect(turnActions(state, "p1")).toEqual(["payTaxFlat", "payTaxPercent"]);
    expect(taxChoices(state, state.players[0]!)).toEqual({ flat: 200, percent: 48, rate: 10, income: 480 });
  });

  it("takes $200 to the bank on the flat choice", () => {
    const { state, events } = play(onIncomeTax(480), "payTaxFlat");

    expect(state.players[0]!.cash).toBe(1300);
    expect(events).toEqual([{ type: "payment", from: "p1", to: "bank", amount: 200, reason: "tax", tileIndex: INCOME_TAX }]);
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("takes 10% of the income, rounded down, on the percent choice: not of the cash", () => {
    const { state, events } = play(onIncomeTax(489), "payTaxPercent");

    expect(state.players[0]!.cash).toBe(1500 - 48);
    expect(events).toEqual([{ type: "payment", from: "p1", to: "bank", amount: 48, reason: "tax", tileIndex: INCOME_TAX }]);
  });

  it("charges nothing for 10% of no income", () => {
    expect(percentTax(0, 10)).toBe(0);
    expect(percentTax(9, 10)).toBe(0);
    const { state, events } = play(onIncomeTax(0), "payTaxPercent");
    expect(state.players[0]!.cash).toBe(1500);
    expect(events).toEqual([]);
  });

  it("lets the player roll again after doubles once the tax is paid", () => {
    const game = newGame(3);
    game.players[0]!.position = 2; // Treasure → 2 + [1, 1] = Income Tax
    const state = play(withRolls(game, [1, 1]), "roll").state;
    expect(state.turn.stage.type).toBe("awaitingTaxChoice");

    expect(play(state, "payTaxFlat").state.turn.stage).toEqual({ type: "awaitingRoll" });
  });

  it("allows nothing else until the choice is made", () => {
    const state = onIncomeTax();

    expect(availableActions(state, "p1")).toEqual(["declareBankruptcy", "payTaxFlat", "payTaxPercent"]);
    expect(applyAction(state, "p1", { type: "endTurn" })).toMatchObject({ ok: false, code: "wrongStage" });
    expect(applyAction(state, "p2", { type: "payTaxFlat" })).toMatchObject({ ok: false, code: "notYourTurn" });
  });

  it("goes into the Holiday pot when that setting is on", () => {
    const { state, events } = play(onIncomeTax(0, { holidayPot: true }), "payTaxFlat");

    expect(state.players[0]!.cash).toBe(1300);
    expect(state.holidayPot).toBe(200);
    expect(events.at(-1)).toMatchObject({ type: "payment", to: "pot", amount: 200 });
  });

  it("leaves the rest owed when the player can't pay the flat choice", () => {
    const game = newGame(3);
    game.players[0]!.cash = 150;
    game.players[0]!.position = 0;
    const state = play(withRolls(game, [1, 3]), "roll").state;
    const paid = play(state, "payTaxFlat").state;
    expect(paid.players[0]!.cash).toBe(0);
    expect(paid.debts).toMatchObject([{ from: "p1", to: "bank", amount: 50 }]);
  });
});

describe("the starting money", () => {
  it("is the first round's income, so 10% on the first lap counts it", () => {
    const game = newGame(3);
    expect(game.players.map((p) => p.incomeThisRound)).toEqual([1500, 1500, 1500]);
    const onTax = atStage(game, { type: "awaitingTaxChoice", tileIndex: tileNamed("Income Tax") });
    expect(taxChoices(onTax, game.players[0]!)).toMatchObject({ flat: 200, percent: 150, rate: 10, income: 1500 });
  });

  it("follows the starting cash setting", () => {
    expect(newGame(2, { startingCash: 2000 }).players[0]!.incomeThisRound).toBe(2000);
  });

  it("is not counted again after the player's first turn: it is an asset then", () => {
    const after = play(atStage(newGame(3), { type: "awaitingEndTurn" }), "endTurn").state;

    expect(after.players.map((p) => p.incomeThisRound)).toEqual([0, 1500, 1500]);
  });
});

describe("income this round", () => {
  it("counts the Start bonus, rent received in other players' turns and building sales", () => {
    // p1 passes Start (+$200); p2 then pays p1 rent on Mudbrook.
    const game = newGame(3);
    game.players[0]!.position = 38;
    game.properties[1] = { owner: "p1", buildings: 0, mortgaged: false };
    game.players[1]!.position = 38;
    let { state } = play(withRolls(game, [2, 3]), "roll"); // 38 → 3: passes Start
    expect(state.players[0]!.incomeThisRound).toBe(1500 + 200); // the first round counts the starting money
    state = play(state, "decline", "closeAuction", "endTurn").state;
    expect(state.players[0]!.incomeThisRound).toBe(0); // p1's turn ended: a new round starts

    state = play(withRolls(state, [1, 2]), "roll").state; // p2: 38 → Mudbrook, $2 rent to p1
    expect(state.players[0]!.incomeThisRound).toBe(2);
  });

  it("doesn't count mortgage loans", () => {
    const game = newGame(3);
    game.properties[5] = { owner: "p1", buildings: 0, mortgaged: false };
    const { state } = play(game, { type: "mortgage", tileIndex: 5 });

    expect(state.players[0]).toMatchObject({ cash: 1600, incomeThisRound: 1500 });
  });
});

describe("Luxury Tax", () => {
  it("takes $100 straight away, with no choice", () => {
    const { state } = p1Rolls(newGame(3), 35, [1, 2]);

    expect(state.players[0]).toMatchObject({ position: LUXURY_TAX, cash: 1400 });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });
});

describe("the Holiday tile", () => {
  it("pays out the whole pot when that setting is on", () => {
    const game = newGame(3, { holidayPot: true });
    game.holidayPot = 350;
    const { state, events } = p1Rolls(game, 15, [2, 3]);

    expect(state.players[0]).toMatchObject({ position: HOLIDAY, cash: 1850 });
    expect(state.holidayPot).toBe(0);
    expect(events.slice(-2)).toEqual([
      { type: "payment", from: "pot", to: "p1", amount: 350, reason: "holidayPot", tileIndex: HOLIDAY },
      { type: "wentOnHoliday", playerId: "p1", missesNextTurn: true },
    ]);
  });

  it("pays nothing when that setting is off", () => {
    const game = newGame(3);
    game.holidayPot = 350;
    const { state, events } = p1Rolls(game, 15, [2, 3]);

    expect(state.players[0]!.cash).toBe(1500);
    expect(state.holidayPot).toBe(350);
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved", "wentOnHoliday"]);
  });

  it("pays nothing when the pot is empty", () => {
    const { events } = p1Rolls(newGame(3, { holidayPot: true }), 15, [2, 3]);

    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved", "wentOnHoliday"]);
  });

  it("collects what earlier players paid in", () => {
    // p1 pays Income Tax into the pot; p2 then lands on Holiday.
    const game = newGame(3, { holidayPot: true });
    game.players[1]!.position = 15;
    const { state } = play(withRolls(game, [1, 3], [2, 3]), "roll", "payTaxFlat", "endTurn", "roll");

    expect(state.players.map((p) => p.cash)).toEqual([1300, 1700, 1500]);
    expect(state.holidayPot).toBe(0);
  });

  it("ends the turn", () => {
    const { state, events } = p1Rolls(newGame(3), 15, [2, 3]);

    expect(state.players[0]).toMatchObject({ position: HOLIDAY, onHoliday: true });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events.at(-1)).toEqual({ type: "wentOnHoliday", playerId: "p1", missesNextTurn: true });
  });

  it("with doubles, only cancels the extra roll: no turn is missed", () => {
    const { state, events } = p1Rolls(newGame(3), 16, [2, 2]);

    expect(state.players[0]).toMatchObject({ position: HOLIDAY, onHoliday: false });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(state.turn.rollAgain).toBe(false);
    expect(events.at(-1)).toEqual({ type: "wentOnHoliday", playerId: "p1", missesNextTurn: false });
    // p2 plays next, and then p1 again as normal.
    expect(play(state, "endTurn").events).toEqual([{ type: "turnStarted", playerId: "p2", turnNumber: 2 }]);
  });

  it("skips the player's next turn, once", () => {
    // p1 lands on Holiday; p2 and p3 play; p1's turn is skipped, so p2 is next.
    const game = newGame(3);
    game.players[0]!.position = 15;
    let { state, events } = play(withRolls(game, [2, 3]), "roll", "endTurn");
    expect(state.currentPlayerIndex).toBe(1);

    state = play(withRolls(state, [1, 2]), "roll", "decline", "closeAuction", "endTurn").state; // p2: Start → 3 (Clayton Row)
    state = play(withRolls(state, [5, 3]), "roll").state; // p3: Start → 8 (Coral Bay)
    ({ state, events } = play(state, "decline", "closeAuction", "endTurn"));

    expect(events.slice(-2)).toEqual([
      { type: "turnSkipped", playerId: "p1" },
      { type: "turnStarted", playerId: "p2", turnNumber: 4 },
    ]);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.players[0]!.onHoliday).toBe(false);
  });

  it("skips everyone on holiday, and never loops for ever", () => {
    const game = newGame(2);
    game.players[0]!.position = 15;
    game.players[1]!.onHoliday = true;
    game.players[1]!.position = HOLIDAY;
    // p1 lands on Holiday too; ending the turn skips p2, then p1, and p2 plays.
    const { state, events } = play(withRolls(game, [2, 3]), "roll", "endTurn");

    expect(events.slice(-3)).toEqual([
      { type: "turnSkipped", playerId: "p2" },
      { type: "turnSkipped", playerId: "p1" },
      { type: "turnStarted", playerId: "p2", turnNumber: 2 },
    ]);
    expect(state.players.map((p) => p.onHoliday)).toEqual([false, false]);
  });
});
