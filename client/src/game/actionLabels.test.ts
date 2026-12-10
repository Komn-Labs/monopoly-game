import { describe, expect, it } from "vitest";
import { availableActions, createGame, isTurnActionType, tileNamed, type GameState } from "@game/shared";
import { actionLabel, blockedByDebt, jailAttempt, jailPrompt, nextStep, shortcutAction, taxInfoLines } from "./actionLabels.js";
import { bankruptcyQuestion } from "./debtText.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "labels",
});
const ann = game.players[0]!;
const jailed = (jailTurns: number): GameState => ({
  ...game,
  players: game.players.map((p) => (p.id === "a" ? { ...p, inJail: true, jailTurns } : p)),
});

describe("actionLabel", () => {
  it("names each action", () => {
    expect(actionLabel("roll", game)).toBe("Roll dice");
    expect(actionLabel("decline", game)).toBe("🔨 Auction it");
    expect(actionLabel("decline", { ...game, settings: { ...game.settings, auctions: false } })).toBe("Don’t buy");
    expect(actionLabel("payJailFine", game)).toBe("Pay $50 fine");
    expect(actionLabel("useJailCard", game)).toBe("Use jail card");
    expect(actionLabel("endTurn", game)).toBe("End turn");
  });

  it("calls rolling in jail a roll for doubles", () => {
    expect(actionLabel("roll", jailed(0))).toBe("Roll for doubles");
  });

  it("puts the price on Buy", () => {
    const buying: GameState = {
      ...game,
      turn: { ...game.turn, stage: { type: "awaitingBuyDecision", tileIndex: tileNamed("Royal Heights") } },
    };
    expect(actionLabel("buy", buying)).toBe("Buy for $400");
  });
});

describe("jail attempts", () => {
  it("counts the next roll, from 1 to 3", () => {
    expect(jailAttempt({ ...ann, inJail: true, jailTurns: 0 })).toBe(1);
    expect(jailAttempt({ ...ann, inJail: true, jailTurns: 2 })).toBe(3);
  });

  it("explains the choice, and warns on the last try", () => {
    expect(jailPrompt({ ...ann, inJail: true, jailTurns: 1 })).toBe(
      "Attempt 2 of 3: roll doubles to get out, or pay the fine and end your turn.",
    );
    expect(jailPrompt({ ...ann, inJail: true, jailTurns: 2 })).toBe(
      "Last try (3 of 3): if it isn't doubles, you must pay the $50 fine, and your turn ends.",
    );
  });
});

describe("nextStep", () => {
  const at = (turn: Partial<GameState["turn"]>, state: GameState = game): GameState => ({
    ...state,
    turn: { ...state.turn, ...turn },
  });

  it("asks for a roll at the start of a turn", () => {
    expect(nextStep(game)).toBe("Roll the dice to move.");
  });

  it("says to roll again after doubles, and warns before the third", () => {
    expect(nextStep(at({ doublesCount: 1, rollAgain: true }))).toBe("Doubles! Roll again.");
    expect(nextStep(at({ doublesCount: 2, rollAgain: true }))).toBe(
      "Doubles again! Roll again. A third double in a row sends you to jail.",
    );
  });

  it("explains the jail choice before a roll in jail", () => {
    expect(nextStep(jailed(0))).toBe("Attempt 1 of 3: roll doubles to get out, or pay the fine and end your turn.");
  });

  it("says the move is done, or that the player is now in jail", () => {
    expect(nextStep(at({ stage: { type: "awaitingEndTurn" } }))).toBe("Your move is done. End your turn.");
    expect(nextStep(at({ stage: { type: "awaitingEndTurn" } }, jailed(0)))).toBe("You're in jail now. End your turn.");
  });

  it("explains the Income Tax choice without giving the amount away", () => {
    const onTax = (incomeThisRound: number) =>
      at({ stage: { type: "awaitingTaxChoice", tileIndex: tileNamed("Income Tax") } }, {
        ...game,
        players: game.players.map((p) => (p.id === "a" ? { ...p, incomeThisRound } : p)),
      });
    const line = "Income Tax: pay $200, or 10% of what you received since your last turn. Think back: which costs less?";
    expect(nextStep(onTax(480))).toBe(line);
    expect(nextStep(onTax(2500))).toBe(line);
    expect(actionLabel("payTaxFlat", onTax(480))).toBe("Pay $200");
    expect(actionLabel("payTaxPercent", onTax(480))).toBe("Pay 10% of income");
    const info = taxInfoLines(200, 10).map((l) => l.text);
    expect(info[0]).toBe("10% of all the money you received since the end of your last turn.");
    expect(info.at(-1)).toBe("10% costs less than $200 if you received less than $2,000.");
    expect(info.join(" ")).toContain("starting money");
    expect(info.join(" ")).not.toContain("$480");
  });

  it("says a player on holiday misses their next turn", () => {
    const away = { ...game, players: game.players.map((p) => (p.id === "a" ? { ...p, onHoliday: true } : p)) };
    expect(nextStep(at({ stage: { type: "awaitingEndTurn" } }, away))).toBe(
      "You're on holiday: your next turn is skipped. End your turn.",
    );
  });

  it("says doubles onto Holiday only cost the extra roll", () => {
    const beach = { ...game, players: game.players.map((p) => (p.id === "a" ? { ...p, position: tileNamed("Holiday") } : p)) };
    expect(nextStep(at({ stage: { type: "awaitingEndTurn" }, lastRoll: [3, 3] }, beach))).toBe(
      "Holiday: your doubles are cancelled, but you don't miss a turn. End your turn.",
    );
  });

  it("names the tile waiting to be bought", () => {
    expect(nextStep(at({ stage: { type: "awaitingBuyDecision", tileIndex: tileNamed("Mudbrook") } }))).toBe(
      "Buy Mudbrook, or put it up for auction.",
    );
    const noAuctions = { ...at({ stage: { type: "awaitingBuyDecision", tileIndex: tileNamed("Mudbrook") } }) };
    noAuctions.settings = { ...noAuctions.settings, auctions: false };
    expect(nextStep(noAuctions)).toBe("Buy Mudbrook, or leave it.");
  });
});

describe("nextStep for a player who owes", () => {
  const owing = (owner: boolean): GameState => {
    const state: GameState = JSON.parse(JSON.stringify(game));
    state.players[0]!.cash = 0;
    state.debts = [{ from: ann.id, to: state.players[1]!.id, amount: 30, reason: "card" }];
    if (owner) state.properties[tileNamed("Mudbrook")]!.owner = ann.id;
    return state;
  };

  it("says to raise the money first", () => {
    expect(nextStep(owing(true))).toBe(
      `You owe $30 to ${game.players[1]!.name}. Click your properties to sell houses or mortgage, or trade, before you play on.`,
    );
  });

  it("also offers bankruptcy when the money is owed to the bank", () => {
    const state = owing(true);
    state.debts = [{ from: ann.id, to: "bank", amount: 30, reason: "card" }];

    expect(nextStep(state)).toBe(
      "You owe $30 to the bank. Click your properties to sell houses or mortgage, trade, or declare bankruptcy.",
    );
  });

  it("says a third failed roll keeps the player in jail until the fine is paid", () => {
    const state = owing(true);
    state.players[0] = { ...state.players[0]!, inJail: true, jailTurns: 3 };
    state.turn.stage = { type: "awaitingEndTurn" };
    state.debts = [{ from: ann.id, to: "bank", amount: 50, reason: "jailFine" }];

    expect(nextStep(state)).toMatch(/^You stay in jail until the fine is paid\. You owe \$50/);
  });

  const blocked = (state: GameState) =>
    blockedByDebt(state, availableActions(state, ann.id).filter(isTurnActionType));

  it("holds back rolling, or ending the turn", () => {
    const state = owing(true);
    expect(blocked(state)).toEqual(["roll"]);

    state.turn.stage = { type: "awaitingEndTurn" };
    expect(blocked(state)).toEqual(["endTurn"]);
  });

  it("holds back all the jail choices", () => {
    const state = owing(true);
    state.players[0] = { ...state.players[0]!, inJail: true, jailCards: ["chance"] };

    expect(blocked(state)).toEqual(["roll", "payJailFine", "useJailCard"]);
  });

  it("holds back nothing from a player who owes nothing", () => {
    expect(blocked(game)).toEqual([]);
  });

  it("points to trading or bankruptcy when there is nothing to raise it from", () => {
    expect(nextStep(owing(false))).toBe(
      `You owe $30 to ${game.players[1]!.name} and have nothing left to sell or mortgage. Trade for the money, or declare bankruptcy.`,
    );
  });

  it("names the winner once the game is over, even one who still owes", () => {
    const over: GameState = { ...owing(false), status: "finished", winnerId: ann.id };
    expect(nextStep(over)).toBe(`${ann.name} wins the game!`);
  });

  it("asks before bankruptcy, saying who gets the property", () => {
    expect(bankruptcyQuestion(owing(false), ann.id)).toBe(
      `Declare bankruptcy? ${ann.name} leaves the game. ${game.players[1]!.name} gets all your properties, mortgages and all. This can't be undone.`,
    );
    expect(bankruptcyQuestion(game, ann.id)).toContain("Your properties go back to the bank.");
  });
});

describe("shortcutAction", () => {
  it("rolls when rolling is on offer, else ends the turn", () => {
    expect(shortcutAction(game, ["roll"])).toBe("roll");
    expect(shortcutAction(game, ["endTurn"])).toBe("endTurn");
  });

  it("does nothing when neither is on offer", () => {
    expect(shortcutAction(game, ["buy", "decline"])).toBeNull();
    expect(shortcutAction(game, [])).toBeNull();
  });

  it("does nothing for a jailed player who still has to choose", () => {
    expect(shortcutAction(jailed(0), ["roll", "payJailFine"])).toBeNull();
    const doneInJail: GameState = { ...jailed(1), turn: { ...game.turn, stage: { type: "awaitingEndTurn" } } };
    expect(shortcutAction(doneInJail, ["endTurn"])).toBe("endTurn");
  });
});
