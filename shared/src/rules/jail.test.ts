import { describe, expect, it } from "vitest";
import {
  JAIL_CARD_ID,
  JAIL_FINE,
  JAIL_INDEX,
  applyAction,
  type DiceRoll,
  type GameState,
} from "../index.js";
import { newGame, ownEverything, play, playAs, turnActions, withRolls } from "../testUtils.js";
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
  it("frees the player and passes the turn, without moving", () => {
    const { state, events } = play(p1InJail(), "payJailFine");

    expect(state.players[0]).toMatchObject({ inJail: false, cash: 1500 - JAIL_FINE, position: JAIL_INDEX });
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn).toMatchObject({ number: 2, stage: { type: "awaitingRoll" } });
    expect(events).toEqual([
      { type: "payment", from: "p1", to: "bank", amount: JAIL_FINE, reason: "jailFine" },
      { type: "leftJail", playerId: "p1", how: "paidFine" },
      { type: "turnStarted", playerId: "p2", turnNumber: 2 },
    ]);
  });

  it("lets the player roll as normal on their next turn, doubles and all", () => {
    let state = play(p1InJail(), "payJailFine").state;
    state = play(rolling(state, [4, 5]), "roll", "endTurn").state; // p2
    state = play(rolling(state, [4, 5]), "roll", "endTurn").state; // p3

    state = play(rolling(state, [1, 1]), "roll").state;

    expect(state.players[0]!.position).toBe(12);
    expect(state.turn.stage.type).toBe("awaitingRoll");
  });

  it("goes into the Holiday pot when that setting is on", () => {
    const game = p1InJail((g) => (g.settings.holidayPot = true));

    expect(play(game, "payJailFine").state.holidayPot).toBe(JAIL_FINE);
  });
});

describe("using a jail card", () => {
  it("frees the player and passes the turn; the card counts as drawn until its deck's next round", () => {
    const game = p1InJail((g) => {
      g.players[0]!.jailCards = ["chest"];
      g.decks.chest = g.decks.chest.filter((id) => id !== JAIL_CARD_ID.chest);
    });
    const { state, events } = play(game, "useJailCard");

    expect(state.players[0]).toMatchObject({ inJail: false, jailCards: [], cash: 1500, position: JAIL_INDEX });
    expect(state.decks.chest).toEqual(game.decks.chest);
    expect(state.decks.chest).not.toContain(JAIL_CARD_ID.chest);
    expect(state.currentPlayerIndex).toBe(1);
    expect(events).toEqual([
      { type: "leftJail", playerId: "p1", how: "usedCard" },
      { type: "turnStarted", playerId: "p2", turnNumber: 2 },
    ]);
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

  it("is refused to a player who isn't in jail", () => {
    expect(applyAction(newGame(3), "p1", { type: "payJailFine" })).toMatchObject({ ok: false, code: "notAllowed" });
  });
});

describe(`the ${MAX_JAIL_ROLLS}rd failed roll`, () => {
  const lastTry = (setup?: (game: GameState) => void) =>
    p1InJail((g) => {
      g.players[0]!.jailTurns = MAX_JAIL_ROLLS - 1;
      setup?.(g);
    });
  const STATION = 5;
  const mortgage = { type: "mortgage", tileIndex: STATION } as const;
  /** p1 failed the third roll holding $20: they owe $30 and stay. */
  const waiting = (setup?: (game: GameState) => void) =>
    play(
      rolling(
        lastTry((g) => {
          g.players[0]!.cash = 20;
          setup?.(g);
        }),
        [1, 2],
      ),
      "roll",
    );

  it("takes the fine, frees the player without moving and passes the turn", () => {
    const { state, events } = play(rolling(lastTry(), [1, 2]), "roll");

    expect(state.players[0]).toMatchObject({ inJail: false, jailTurns: 0, position: JAIL_INDEX, cash: 1500 - JAIL_FINE });
    expect(state.currentPlayerIndex).toBe(1);
    expect(events.map((e) => e.type)).toEqual(["diceRolled", "payment", "leftJail", "turnStarted"]);
    expect(events[2]).toEqual({ type: "leftJail", playerId: "p1", how: "thirdFailedRoll" });
  });

  it("keeps a player who can't pay it all in jail, owing the rest", () => {
    const { state, events } = waiting();

    expect(state.players[0]).toMatchObject({ inJail: true, jailTurns: MAX_JAIL_ROLLS, cash: 0 });
    expect(state.debts).toMatchObject([{ from: "p1", to: "bank", amount: 30 }]);
    expect(state.currentPlayerIndex).toBe(0);
    expect(events.at(-1)).toEqual({ type: "stayedInJail", playerId: "p1", failedRolls: MAX_JAIL_ROLLS });
    expect(applyAction(state, "p1", { type: "endTurn" })).toMatchObject({ ok: false, code: "notAllowed" });
  });

  it("frees them once they raise the money, and passes the turn", () => {
    const { state, events } = play(waiting().state, mortgage);

    expect(state.players[0]).toMatchObject({ inJail: false, jailTurns: 0, position: JAIL_INDEX, cash: 70 });
    expect(state.debts).toEqual([]);
    expect(state.currentPlayerIndex).toBe(1);
    expect(events.map((e) => e.type)).toEqual(["mortgaged", "payment", "payment", "leftJail", "turnStarted"]);
  });

  it("keeps them in while part of the fine is still owed", () => {
    const owing = waiting((g) => (g.players[0]!.cash = 0)).state;
    owing.debts[0]!.amount = 150; // more than the station's $100 mortgage

    const { state } = play(owing, mortgage);

    expect(state.players[0]!.inJail).toBe(true);
    expect(state.currentPlayerIndex).toBe(0);
  });

  it("frees them when another player's trade pays it", () => {
    const offered = play(waiting().state, {
      type: "offerTrade",
      to: "p2",
      give: { cash: 0, tiles: [STATION], jailCards: 0 },
      get: { cash: 100, tiles: [], jailCards: 0 },
    }).state;

    const { state } = playAs(offered, "p2", { type: "acceptTrade", offerId: 1 });

    expect(state.players[0]).toMatchObject({ inJail: false, cash: 70 });
    expect(state.currentPlayerIndex).toBe(1);
  });

  it("lets them go bankrupt instead", () => {
    const { state } = play(waiting().state, "declareBankruptcy");

    expect(state.players[0]).toMatchObject({ bankrupt: true, inJail: false, jailTurns: 0 });
    expect(state.currentPlayerIndex).toBe(1);
  });

  it("comes after failed rolls counted across the player's turns", () => {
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
    expect(state.players[0]).toMatchObject({ inJail: false, position: JAIL_INDEX });
  });
});
