import { describe, expect, it } from "vitest";
import {
  JAIL_CARD_ID,
  JAIL_FINE,
  JAIL_INDEX,
  applyAction,
  type DiceRoll,
  type GameState,
} from "../index.js";
import { newGame, ownEverything, play, turnActions, withRolls } from "../testUtils.js";
import { MAX_JAIL_ROLLS } from "./jail.js";

const GO_TO_JAIL = 30;

/**
 * A 3-player game where p1 is in jail at the start of their turn. p1 owns every
 * tile, so moving out of jail lands quietly (the dice used avoid tax and cards).
 */
function p1InJail(setup?: (game: GameState) => void): GameState {
  const game = ownEverything(newGame(3), "p1");
  Object.assign(game.players[0]!, { position: JAIL_INDEX, inJail: true, jailTurns: 0 });
  setup?.(game);
  return game;
}

const rolling = (game: GameState, ...dice: DiceRoll[]) => withRolls(game, ...dice);

describe("going to jail", () => {
  it("happens on the Go to Jail tile, with no Start bonus and the turn over", () => {
    const game = newGame(3);
    game.players[0]!.position = 25;
    const { state, events } = play(rolling(game, [2, 3]), "roll");

    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, inJail: true, jailTurns: 0, cash: 1500 });
    expect(events.slice(1)).toEqual([
      { type: "moved", playerId: "p1", from: 25, to: GO_TO_JAIL, steps: 5 },
      { type: "wentToJail", playerId: "p1", reason: "goToJailTile" },
    ]);
    expect(turnActions(state, "p1")).toEqual(["endTurn"]);
  });

  it("cancels the extra roll from doubles", () => {
    const game = newGame(3);
    game.players[0]!.position = 26;
    const { state } = play(rolling(game, [2, 2]), "roll");

    expect(state.players[0]!.inJail).toBe(true);
    expect(state.turn).toMatchObject({ rollAgain: false, stage: { type: "awaitingEndTurn" } });
  });
});

describe("choices in jail", () => {
  it("are rolling or paying the fine", () => {
    expect(turnActions(p1InJail(), "p1")).toEqual(["roll", "payJailFine"]);
  });

  it("include using a jail card when the player has one", () => {
    const game = p1InJail((g) => (g.players[0]!.jailCards = ["chance"]));

    expect(turnActions(game, "p1")).toEqual(["roll", "payJailFine", "useJailCard"]);
  });

  it(`are only rolling without $${JAIL_FINE} or a card`, () => {
    const game = p1InJail((g) => (g.players[0]!.cash = JAIL_FINE - 1));

    expect(turnActions(game, "p1")).toEqual(["roll"]);
  });
});

describe("paying the fine", () => {
  it("frees the player, who then rolls and moves as normal", () => {
    const { state, events } = play(p1InJail(), "payJailFine");

    expect(state.players[0]).toMatchObject({ inJail: false, cash: 1500 - JAIL_FINE, position: JAIL_INDEX });
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(events).toEqual([
      { type: "payment", from: "p1", to: "bank", amount: JAIL_FINE, reason: "jailFine" },
      { type: "leftJail", playerId: "p1", how: "paidFine" },
    ]);

    const moved = play(rolling(state, [4, 5]), "roll").state;
    expect(moved.players[0]!.position).toBe(19);
  });

  it("goes into the Holiday pot when that setting is on", () => {
    const game = p1InJail((g) => (g.settings.holidayPot = true));

    expect(play(game, "payJailFine").state.holidayPot).toBe(JAIL_FINE);
  });
});

describe("using a jail card", () => {
  it("frees the player and returns the card to the bottom of its deck", () => {
    const game = p1InJail((g) => {
      g.players[0]!.jailCards = ["chest"];
      g.decks.chest = g.decks.chest.filter((id) => id !== JAIL_CARD_ID.chest);
    });
    const { state, events } = play(game, "useJailCard");

    expect(state.players[0]).toMatchObject({ inJail: false, jailCards: [], cash: 1500 });
    expect(state.decks.chest).toHaveLength(16);
    expect(state.decks.chest.at(-1)).toBe(JAIL_CARD_ID.chest);
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(events).toEqual([{ type: "leftJail", playerId: "p1", how: "usedCard" }]);
  });
});

describe("rolling in jail", () => {
  it("leaves jail on doubles and moves, without an extra roll", () => {
    const { state, events } = play(rolling(p1InJail(), [1, 1]), "roll");

    expect(state.players[0]).toMatchObject({ inJail: false, position: 12, jailTurns: 0 });
    expect(state.turn).toMatchObject({ rollAgain: false, doublesCount: 0, stage: { type: "awaitingEndTurn" } });
    expect(events).toEqual([
      { type: "diceRolled", playerId: "p1", dice: [1, 1], doubles: true },
      { type: "leftJail", playerId: "p1", how: "rolledDoubles" },
      { type: "moved", playerId: "p1", from: JAIL_INDEX, to: 12, steps: 2 },
    ]);
  });

  it("gives no extra roll after a buy decision either", () => {
    const game = newGame(3);
    Object.assign(game.players[0]!, { position: JAIL_INDEX, inJail: true });
    const { state } = play(rolling(game, [2, 2]), "roll");

    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: 14 });
    expect(play(state, "buy").state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("keeps the player in jail on a failed roll", () => {
    const { state, events } = play(rolling(p1InJail(), [1, 2]), "roll");

    expect(state.players[0]).toMatchObject({ inJail: true, position: JAIL_INDEX, jailTurns: 1, cash: 1500 });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events.at(-1)).toEqual({ type: "stayedInJail", playerId: "p1", failedRolls: 1 });
  });

  it(`forces the fine on the ${MAX_JAIL_ROLLS}rd failed roll, then moves`, () => {
    const game = p1InJail((g) => (g.players[0]!.jailTurns = MAX_JAIL_ROLLS - 1));
    const { state, events } = play(rolling(game, [1, 2]), "roll");

    expect(state.players[0]).toMatchObject({ inJail: false, jailTurns: 0, position: 13, cash: 1500 - JAIL_FINE });
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "payment", "leftJail", "moved"]);
    expect(events[2]).toEqual({ type: "leftJail", playerId: "p1", how: "thirdFailedRoll" });
  });

  it("forces the fine even into debt", () => {
    const game = p1InJail((g) => {
      g.players[0]!.jailTurns = MAX_JAIL_ROLLS - 1;
      g.players[0]!.cash = 20;
    });

    const { state } = play(rolling(game, [1, 2]), "roll");
    expect(state.players[0]!.cash).toBe(0);
    expect(state.debts).toMatchObject([{ from: "p1", to: "bank", amount: JAIL_FINE - 20 }]);
  });

  it("counts failed rolls across the player's turns", () => {
    // p1 fails three times; p2 and p3 take their turns in between.
    let state = p1InJail();
    const failedRolls: number[] = [];
    for (let round = 0; round < MAX_JAIL_ROLLS; round++) {
      state = play(rolling(state, [1, 2]), "roll").state; // p1
      failedRolls.push(state.players[0]!.jailTurns);
      if (round < MAX_JAIL_ROLLS - 1) {
        state = play(rolling(play(state, "endTurn").state, [4, 5]), "roll", "endTurn").state; // p2 → 9
        state = play(rolling(state, [4, 5]), "roll", "endTurn").state; // p3 → 9, then p1's turn
      }
    }

    expect(failedRolls).toEqual([1, 2, 0]);
    expect(state.players[0]).toMatchObject({ inJail: false, position: 13, cash: expect.any(Number) });
  });

  it("is refused to a player who isn't in jail", () => {
    expect(applyAction(newGame(3), "p1", { type: "payJailFine" })).toMatchObject({ ok: false, code: "notAllowed" });
  });
});
