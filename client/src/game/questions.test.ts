import { describe, expect, it } from "vitest";
import { createGame, tileNamed, type GameState } from "@game/shared";
import { questionFor, type Asked } from "./questions.js";
import { NOBODY, type Viewer } from "./viewer.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
    { id: "c", name: "Cal", color: "#0f0" },
  ],
  seed: "questions",
});
const changed = (change: (state: GameState) => void): GameState => {
  const state: GameState = JSON.parse(JSON.stringify(game));
  change(state);
  return state;
};
const ask = (asked: Asked, state: GameState, me: Viewer) => questionFor(asked, state, state, me);
const bankrupt: Asked = { about: "bankruptcy", playerId: "a" };
const won = changed((state) => void (state.status = "finished"));
const bobOut = changed((state) => void (state.players[1]!.bankrupt = true));

describe("the question before bankruptcy", () => {
  it("says who leaves and that the bank gets the property", () => {
    expect(ask(bankrupt, game, "a")).toEqual({
      title: "Declare bankruptcy?",
      text: ["Ann leaves the game. Your properties go back to the bank.", "This can’t be undone."],
      stay: "Keep playing",
      go: "Declare bankruptcy",
    });
    expect(ask(bankrupt, game, null)).toEqual(ask(bankrupt, game, "a"));
  });

  it("names the player who is owed and gets everything", () => {
    const owing = changed((state) => {
      state.players[0]!.cash = 0;
      state.debts = [{ from: "a", to: "b", amount: 30, reason: "card" }];
    });
    expect(ask(bankrupt, owing, "a")!.text[0]).toBe("Ann leaves the game. Bob gets all your properties, mortgages and all.");
  });

  it("is over once the turn has passed, the game ended or the engine refuses", () => {
    const bobsTurn = changed((state) => void (state.currentPlayerIndex = 1));
    expect(ask(bankrupt, bobsTurn, "a")).toBeNull();
    // On one screen the next player mustn't be asked the last one's question.
    expect(ask(bankrupt, bobsTurn, null)).toBeNull();
    expect(ask(bankrupt, won, "a")).toBeNull();
    const canStillPay = changed((state) => {
      state.players[0]!.cash = 0;
      state.debts = [{ from: "a", to: "b", amount: 30, reason: "card" }];
      state.properties[tileNamed("Mudbrook")]!.owner = "a";
    });
    expect(ask(bankrupt, canStillPay, "a")).toBeNull();
  });
});

describe("the question before a new game", () => {
  it("is asked on one screen while the game is going", () => {
    expect(ask({ about: "newGame" }, game, null)).toMatchObject({ title: "Start a new game?", go: "Start a new game" });
    expect(ask({ about: "newGame" }, won, null)).toBeNull();
    expect(ask({ about: "newGame" }, game, "a")).toBeNull();
  });
});

describe("the question before leaving", () => {
  it("is asked of a player who is out while the others play on", () => {
    expect(ask({ about: "leave" }, bobOut, "b")).toMatchObject({ title: "Leave this game?", stay: "Keep watching", go: "Leave game" });
  });

  it("isn't asked of a player in the game, once it is over, or of a watcher", () => {
    expect(ask({ about: "leave" }, bobOut, "a")).toBeNull();
    expect(ask({ about: "leave" }, changed((state) => void (state.status = "finished", state.players[1]!.bankrupt = true)), "b")).toBeNull();
    expect(ask({ about: "leave" }, game, NOBODY)).toBeNull();
  });
});
