import { describe, expect, it } from "vitest";
import {
  JAIL_INDEX,
  LAND_ON_START_BONUS,
  PASS_START_BONUS,
  applyAction,
  availableActions,
  isTurnActionType,
  type GameState,
  type TurnActionType,
} from "../index.js";
import { newGame, ownEverything, play, seedForRolls, turnActions, withRolls } from "../testUtils.js";
import { MAX_DOUBLES } from "./roll.js";

/**
 * A game for testing movement alone: p1 owns every tile, so landing on a
 * property asks no questions (no buying, and no rent on your own tiles).
 * The dice in these tests avoid tax, card and Go to Jail tiles.
 */
function movementGame(players: number): GameState {
  return ownEverything(newGame(players), "p1");
}

/** p1 of a 3-player game, with p1 standing on `position`. */
function gameWithP1At(position: number): GameState {
  const game = movementGame(3);
  game.players[0]!.position = position;
  return game;
}

describe("a normal turn", () => {
  it("rolls, moves by the total and waits for the turn to end", () => {
    const { state, events } = play(withRolls(movementGame(3), [4, 5]), "roll");
    const p1 = state.players[0]!;

    expect(p1.position).toBe(9);
    expect(p1.cash).toBe(1500);
    expect(state.turn).toMatchObject({ lastRoll: [4, 5], doublesCount: 0, stage: { type: "awaitingEndTurn" } });
    expect(events).toEqual([
      { type: "diceRolled", playerId: "p1", dice: [4, 5], doubles: false },
      { type: "moved", playerId: "p1", from: 0, to: 9, steps: 9 },
    ]);
  });

  it("passes to the next player after ending the turn", () => {
    const { state } = play(withRolls(movementGame(3), [4, 5]), "roll", "endTurn");

    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn).toMatchObject({ number: 2, lastRoll: null, stage: { type: "awaitingRoll" } });
    expect(turnActions(state, "p2")).toEqual(["roll"]);
  });

  it("only lets the current player roll, once", () => {
    const game = withRolls(movementGame(3), [4, 5]);
    expect(applyAction(game, "p2", { type: "roll" })).toMatchObject({ ok: false, code: "notYourTurn" });

    const { state } = play(game, "roll");
    expect(applyAction(state, "p1", { type: "roll" })).toMatchObject({ ok: false, code: "wrongStage" });
  });

  it("lands on Jail as just visiting", () => {
    const { state } = play(withRolls(gameWithP1At(4), [2, 4]), "roll");

    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, inJail: false });
  });
});

describe("doubles", () => {
  it("let the same player roll again", () => {
    const { state, events } = play(withRolls(movementGame(3), [3, 3]), "roll");

    expect(state.players[0]!.position).toBe(6);
    expect(state.currentPlayerIndex).toBe(0);
    expect(state.turn).toMatchObject({ doublesCount: 1, rollAgain: true, stage: { type: "awaitingRoll" } });
    expect(events[0]).toEqual({ type: "diceRolled", playerId: "p1", dice: [3, 3], doubles: true });
    expect(turnActions(state, "p1")).toEqual(["roll"]);
  });

  it("then a normal roll ends the moving", () => {
    const { state } = play(withRolls(movementGame(3), [3, 3], [2, 3]), "roll", "roll");

    expect(state.players[0]!.position).toBe(11);
    expect(state.turn).toMatchObject({ doublesCount: 1, rollAgain: false, stage: { type: "awaitingEndTurn" } });
  });

  it("two doubles then a normal roll moves three times", () => {
    const { state } = play(withRolls(movementGame(3), [3, 3], [4, 4], [2, 3]), "roll", "roll", "roll");

    expect(state.players[0]!.position).toBe(19);
    expect(state.players[0]!.inJail).toBe(false);
  });

  it("are counted fresh each turn", () => {
    // p1 rolls doubles then ends; p2's doubles count starts from 0.
    const { state } = play(withRolls(movementGame(2), [3, 3], [1, 2], [5, 5]), "roll", "roll", "endTurn", "roll");

    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn.doublesCount).toBe(1);
  });
});

describe(`${MAX_DOUBLES} doubles in a row`, () => {
  const threeDoubles = () => play(withRolls(movementGame(3), [3, 3], [2, 2], [1, 1]), "roll", "roll", "roll");

  it("send the player straight to jail without moving on the third roll", () => {
    const { state, events } = threeDoubles();
    const p1 = state.players[0]!;

    expect(p1).toMatchObject({ position: JAIL_INDEX, inJail: true, jailTurns: 0, cash: 1500 });
    expect(events.slice(-2)).toEqual([
      { type: "diceRolled", playerId: "p1", dice: [1, 1], doubles: true },
      { type: "wentToJail", playerId: "p1", reason: "threeDoubles" },
    ]);
  });

  it("end the player's turn", () => {
    const { state } = threeDoubles();

    expect(state.turn).toMatchObject({ rollAgain: false, stage: { type: "awaitingEndTurn" } });
    expect(turnActions(state, "p1")).toEqual(["endTurn"]);

    const next = play(state, "endTurn").state;
    expect(next.currentPlayerIndex).toBe(1);
    expect(next.turn.doublesCount).toBe(0);
  });

  it("don't pay the Start bonus even when jail is past Start", () => {
    // From 35: [2,2] → 39, [3,3] → 5 (passes Start, +200), [1,1] → jail.
    const { state } = play(withRolls(gameWithP1At(35), [2, 2], [3, 3], [1, 1]), "roll", "roll", "roll");

    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, cash: 1500 + PASS_START_BONUS });
  });
});

describe("passing Start", () => {
  it(`pays $${PASS_START_BONUS} when passing it`, () => {
    const { state, events } = play(withRolls(gameWithP1At(38), [3, 4]), "roll");

    expect(state.players[0]).toMatchObject({ position: 5, cash: 1500 + PASS_START_BONUS });
    expect(events.slice(1)).toEqual([
      { type: "moved", playerId: "p1", from: 38, to: 5, steps: 7 },
      { type: "payment", from: "bank", to: "p1", amount: PASS_START_BONUS, reason: "passedStart" },
    ]);
  });

  it(`pays $${LAND_ON_START_BONUS} instead when landing exactly on it`, () => {
    const { state, events } = play(withRolls(gameWithP1At(33), [3, 4]), "roll");

    expect(state.players[0]).toMatchObject({ position: 0, cash: 1500 + LAND_ON_START_BONUS });
    expect(events.at(-1)).toEqual({ type: "payment", from: "bank", to: "p1", amount: LAND_ON_START_BONUS, reason: "landedOnStart" });
  });

  it("pays nothing when it isn't reached", () => {
    const { state, events } = play(withRolls(gameWithP1At(30), [3, 6]), "roll");

    expect(state.players[0]).toMatchObject({ position: 39, cash: 1500 });
    expect(events.some((e) => e.type === "payment")).toBe(false);
  });

  it("pays once per lap, also after doubles", () => {
    // From 35: [3,3] → 1 (passes Start), [4,5] → 10.
    const { state } = play(withRolls(gameWithP1At(35), [3, 3], [4, 5]), "roll", "roll");

    expect(state.players[0]).toMatchObject({ position: 10, cash: 1500 + PASS_START_BONUS });
  });
});

describe("dice come from the game's generator", () => {
  it("advance the stored generator with every roll", () => {
    const game = newGame(3);
    const { state } = play(game, "roll");

    expect(state.rng).not.toEqual(game.rng);
  });

  it("make a whole game repeatable from its seed", () => {
    const run = () => {
      let state = newGame(4, undefined, "replay");
      const log: string[] = [];
      for (let i = 0; i < 300; i++) {
        const playerId = state.players[state.currentPlayerIndex]!.id;
        const type = availableActions(state, playerId).find(
          (t): t is TurnActionType | "closeAuction" => (isTurnActionType(t) && t !== "declareBankruptcy") || t === "closeAuction",
        );
        if (!type) throw new Error("No turn action available");
        const result = applyAction(state, playerId, { type });
        if (!result.ok) throw new Error(result.reason);
        state = result.state;
        log.push(...result.events.map((e) => JSON.stringify(e)));
      }
      return { state, log };
    };

    const first = run();
    const second = run();
    expect(first.log.length).toBeGreaterThan(300);
    expect(second).toEqual(first);
  });

  it("find seeds for exact rolls quickly enough for tests", () => {
    const started = Date.now();
    seedForRolls([6, 6], [5, 5], [4, 4]);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
