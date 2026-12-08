import { describe, expect, it } from "vitest";
import type { GameAction, GameEvent } from "../actions.js";
import { actionRejection, applyAction } from "../applyAction.js";
import { tileNamed } from "../board.js";
import { CARDS, type CardDeck, type CardEffect } from "../cards.js";
import { JAIL_FINE } from "../config.js";
import { actionsExceptTrade, deepFreeze, giveSet, newGame, play, playAs, withRolls } from "../testUtils.js";
import type { GameState } from "../types.js";
import { amountOwed, mustPayFirst } from "./debt.js";
import { drawCard } from "./drawCard.js";

const MUDBROOK = tileNamed("Mudbrook");
const CLAYTON_ROW = tileNamed("Clayton Row"); // rent $4
const STATION = tileNamed("North Station"); // price $200, mortgage $100
const mortgage: GameAction = { type: "mortgage", tileIndex: STATION };

const cash = (state: GameState) => state.players.map((p) => p.cash);
const own = (state: GameState, owner: string, ...tiles: number[]) => {
  for (const index of tiles) state.properties[index]!.owner = owner;
  return state;
};
/** `from` owes `to` $`amount` already, and so has no cash. */
const owing = (state: GameState, from: string, to: string, amount: number) => {
  state.players.find((p) => p.id === from)!.cash = 0;
  state.debts.push({ from, to, amount, reason: "rent" });
  return state;
};
/** p1 rolls from Start onto Clayton Row, which p2 owns. */
const landOnRent = (state: GameState) => play(withRolls(own(state, "p2", CLAYTON_ROW), [1, 2]), "roll");

/** The current player draws this card (the first of its kind in the deck). */
function draw(state: GameState, deck: CardDeck, kind: CardEffect["kind"]): { state: GameState; events: GameEvent[] } {
  const draft = structuredCopy(state);
  const id = CARDS[deck].findIndex((card) => card.effect.kind === kind);
  draft.decks[deck] = [id, ...draft.decks[deck].filter((other) => other !== id)];
  const events = drawCard(draft, draft.players[draft.currentPlayerIndex]!, deck, () => []);
  return { state: draft, events };
}
const structuredCopy = (state: GameState): GameState => JSON.parse(JSON.stringify(state)) as GameState;

describe("a charge a player can't pay in full", () => {
  it("takes what they have now and leaves the rest owed", () => {
    const game = newGame(3);
    game.players[0]!.cash = 3;

    const { state, events } = landOnRent(game);

    expect(cash(state)).toEqual([0, 1503, 1500]);
    expect(state.debts).toEqual([{ from: "p1", to: "p2", amount: 1, reason: "rent", tileIndex: CLAYTON_ROW }]);
    expect(events.slice(2)).toEqual([
      { type: "payment", from: "p1", to: "p2", amount: 3, reason: "rent", tileIndex: CLAYTON_ROW },
      { type: "debtOwed", from: "p1", to: "p2", amount: 1, reason: "rent", tileIndex: CLAYTON_ROW },
    ]);
    expect(amountOwed(state, "p1")).toBe(1);
    expect(amountOwed(state, "p2")).toBe(0);
  });

  it("is all owed by a player with nothing", () => {
    const game = newGame(3);
    game.players[0]!.cash = 0;

    const { state, events } = landOnRent(game);

    expect(cash(state)).toEqual([0, 1500, 1500]);
    expect(amountOwed(state, "p1")).toBe(4);
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "moved", "debtOwed"]);
  });

  it("collects from every player at once, short ones paying what they have", () => {
    const game = newGame(4);
    game.players[2]!.cash = 4; // the birthday card asks for $10

    const { state } = draw(game, "chest", "collectFromEach");

    expect(cash(state)).toEqual([1524, 1490, 0, 1490]);
    expect(state.debts).toEqual([{ from: "p3", to: "p1", amount: 6, reason: "card" }]);
    // The player on turn is not held up by someone else's debt.
    expect(mustPayFirst(state, "p1")).toBe(false);
  });

  it("pays 'every player' in turn order until the money runs out", () => {
    const game = newGame(4);
    game.currentPlayerIndex = 1;
    game.players[1]!.cash = 70; // the card gives $50 to each of the other three

    const { state } = draw(game, "chance", "payEach");

    expect(cash(state)).toEqual([1500, 0, 1550, 1520]);
    expect(state.debts).toEqual([
      { from: "p2", to: "p4", amount: 30, reason: "card" },
      { from: "p2", to: "p1", amount: 50, reason: "card" },
    ]);
  });

  it("owes the Holiday pot when fees go there", () => {
    const game = newGame(3, { holidayPot: true });
    game.players[0]!.cash = 40;
    const { state } = play(withRolls(game, [1, 3]), "roll", "payTaxFlat"); // Income Tax $200

    expect(state.holidayPot).toBe(40);
    expect(state.debts).toEqual([{ from: "p1", to: "pot", amount: 160, reason: "tax", tileIndex: tileNamed("Income Tax") }]);
  });
});

describe("raising the money on your turn", () => {
  const debtor = () => own(owing(newGame(3), "p1", "p2", 30), "p1", STATION);

  it("comes before playing on, in the engine's words", () => {
    const state = debtor();

    expect(mustPayFirst(state, "p1")).toBe(true);
    expect(actionsExceptTrade(state, "p1")).toEqual(["mortgage"]);
    expect(actionRejection(state, "p1", { type: "roll" })).toEqual({
      code: "notAllowed",
      reason: "You owe $30: sell houses, mortgage a tile or trade before you play on",
    });
  });

  it("pays the player who is owed, keeps the rest, and lets the turn go on", () => {
    const { state, events } = play(deepFreeze(debtor()), mortgage);

    expect(cash(state)).toEqual([70, 1530, 1500]);
    expect(state.debts).toEqual([]);
    expect(events.at(-1)).toEqual({ type: "payment", from: "p1", to: "p2", amount: 30, reason: "rent", debt: true });
    expect(actionsExceptTrade(state, "p1")).toContain("roll");
  });

  it("goes on while something is still owed and something can still be raised", () => {
    const state = play(own(owing(newGame(3), "p1", "p2", 250), "p1", STATION, MUDBROOK), mortgage).state;

    expect(cash(state)).toEqual([0, 1600, 1500]);
    expect(amountOwed(state, "p1")).toBe(150);
    expect(mustPayFirst(state, "p1")).toBe(true);
  });

  it("still holds a player with nothing left to sell or mortgage", () => {
    const state = play(own(owing(newGame(3), "p1", "p2", 250), "p1", STATION), mortgage).state;

    expect(amountOwed(state, "p1")).toBe(150);
    expect(mustPayFirst(state, "p1")).toBe(true);
    expect(actionsExceptTrade(state, "p1")).toEqual([]);
    expect(actionRejection(state, "p1", { type: "roll" })?.reason).toBe(
      "You owe $150: trade for the money or declare bankruptcy",
    );
  });

  it("can be done by selling houses", () => {
    const game = giveSet(owing(newGame(3), "p1", "p2", 20), "p1", [MUDBROOK, CLAYTON_ROW]);
    game.properties[MUDBROOK]!.buildings = 1;

    const { state } = play(game, { type: "sellBuilding", tileIndex: MUDBROOK });

    expect(cash(state)).toEqual([5, 1520, 1500]); // a brown house sells for $25
  });

  it("can be done by trading: the cash received pays the debt at once", () => {
    const offered = play(debtor(), {
      type: "offerTrade",
      to: "p3",
      give: { cash: 0, tiles: [STATION], jailCards: 0 },
      get: { cash: 100, tiles: [], jailCards: 0 },
    }).state;

    const { state } = playAs(offered, "p3", { type: "acceptTrade", offerId: 1 });

    expect(cash(state)).toEqual([70, 1530, 1400]);
    expect(state.debts).toEqual([]);
    expect(state.properties[STATION]!.owner).toBe("p3");
  });

  it("comes before ending the turn when the debt is made during it", () => {
    const game = own(newGame(3), "p1", STATION);
    game.players[0]!.cash = 3;
    const landed = landOnRent(game).state;

    expect(actionRejection(landed, "p1", { type: "endTurn" })?.reason).toContain("You owe $1");
    expect(play(landed, mortgage, "endTurn").state.currentPlayerIndex).toBe(1);
  });

  it("can be done while a buy choice waits, which itself waits for the money", () => {
    // A third failed roll in jail forces the fine, then moves onto an unowned tile.
    const game = own(newGame(3), "p1", STATION);
    Object.assign(game.players[0]!, { position: 10, inJail: true, jailTurns: 2, cash: 20 });
    const landed = play(withRolls(game, [1, 2]), "roll").state;

    expect(landed.turn.stage.type).toBe("awaitingBuyDecision");
    expect(amountOwed(landed, "p1")).toBe(JAIL_FINE - 20);
    expect(actionsExceptTrade(landed, "p1")).toEqual(["mortgage"]);
    expect(applyAction(landed, "p1", { type: "decline" }).ok).toBe(false);
    expect(play(landed, mortgage, "decline").state.turn.stage.type).toBe("auction");
  });

  it("is not possible off your turn", () => {
    const state = own(owing(newGame(3), "p2", "p1", 30), "p2", STATION);

    expect(applyAction(state, "p2", mortgage)).toMatchObject({ ok: false, code: "notYourTurn" });
    expect(actionsExceptTrade(state, "p2")).toEqual([]);
    expect(mustPayFirst(state, "p2")).toBe(false);
  });

  it("waits for the debtor's turn, then holds it", () => {
    const state = own(owing(newGame(3), "p2", "p3", 30), "p2", STATION);
    state.turn.stage = { type: "awaitingEndTurn" };

    const next = play(state, "endTurn").state;

    expect(next.currentPlayerIndex).toBe(1);
    expect(actionsExceptTrade(next, "p2")).toEqual(["mortgage"]);
  });
});

describe("money a debtor receives", () => {
  it("goes to the debt at once, and still counts as income", () => {
    const game = owing(own(newGame(3), "p2", CLAYTON_ROW), "p2", "p3", 3);

    const { state, events } = landOnRent(game);

    expect(cash(state)).toEqual([1496, 1, 1503]);
    expect(state.debts).toEqual([]);
    expect(events.slice(2)).toMatchObject([
      { type: "payment", from: "p1", to: "p2", amount: 4 },
      { type: "payment", from: "p2", to: "p3", amount: 3, debt: true },
    ]);
    expect(state.players.map((p) => p.incomeThisRound)).toEqual([0, 4, 3]);
  });

  it("passes down a chain of debts, oldest first", () => {
    // p2 owes p3 $2 and then p1 $5; p3 owes p1 $1.
    const game = owing(owing(owing(newGame(3), "p2", "p3", 2), "p3", "p1", 1), "p2", "p1", 5);

    const { state } = landOnRent(game);

    expect(cash(state)).toEqual([1499, 0, 1]);
    expect(state.debts).toEqual([{ from: "p2", to: "p1", amount: 3, reason: "rent" }]);
  });
});
