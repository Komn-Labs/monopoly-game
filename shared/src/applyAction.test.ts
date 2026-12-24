import { describe, expect, it } from "vitest";
import {
  JAIL_FINE,
  actionRejection,
  applyAction,
  availableActions,
  clonePlain,
  isGameAction,
  plainAction,
  tileNamed,
  type ActionResult,
  type GameAction,
  type GameActionType,
  type GameState,
} from "./index.js";
import { atStage, deepFreeze, newGame } from "./testUtils.js";

const END_TURN: GameAction = { type: "endTurn" };

/** A 3-player game where it's p1's turn and p1 has finished moving. */
const readyToEnd = () => atStage(newGame(3), { type: "awaitingEndTurn" });

function expectOk(result: ActionResult) {
  if (!result.ok) throw new Error(`Expected success, got ${result.code}: ${result.reason}`);
  return result;
}

function expectRejected(result: ActionResult, code: string) {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.code).toBe(code);
    expect(result.reason.length).toBeGreaterThan(0);
  }
}

describe("endTurn", () => {
  it("passes the turn to the next player and resets the turn", () => {
    const game = readyToEnd();
    game.turn.doublesCount = 1;
    game.turn.lastRoll = [3, 4];

    const { state, events } = expectOk(applyAction(game, "p1", END_TURN));

    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn).toEqual({
      number: 2,
      doublesCount: 0,
      lastRoll: null,
      rollAgain: false,
      stage: { type: "awaitingRoll" },
    });
    expect(events).toEqual([{ type: "turnStarted", playerId: "p2", turnNumber: 2 }]);
  });

  it("wraps from the last player back to the first", () => {
    const game = { ...readyToEnd(), currentPlayerIndex: 2 };

    const { state } = expectOk(applyAction(game, "p3", END_TURN));

    expect(state.currentPlayerIndex).toBe(0);
  });

  it("skips bankrupt players", () => {
    const game = readyToEnd();
    game.players[1]!.bankrupt = true;

    const { state, events } = expectOk(applyAction(game, "p1", END_TURN));

    expect(state.currentPlayerIndex).toBe(2);
    expect(events[0]).toMatchObject({ playerId: "p3" });
  });
});

describe("applyAction rejects", () => {
  it("unknown or malformed actions", () => {
    const game = readyToEnd();
    for (const bad of [{ type: "cheat" }, { type: 42 }, null, "endTurn", {}]) {
      expectRejected(applyAction(game, "p1", bad as unknown as GameAction), "invalidAction");
    }
  });

  it("any action once the game is over", () => {
    const game: GameState = { ...readyToEnd(), status: "finished" };
    expectRejected(applyAction(game, "p1", END_TURN), "gameOver");
  });

  it("players who aren't in the game", () => {
    expectRejected(applyAction(readyToEnd(), "stranger", END_TURN), "unknownPlayer");
  });

  it("bankrupt players", () => {
    const game = readyToEnd();
    game.players[0]!.bankrupt = true;
    expectRejected(applyAction(game, "p1", END_TURN), "bankrupt");
  });

  it("players acting out of turn, naming whose turn it is", () => {
    const result = applyAction(readyToEnd(), "p2", END_TURN);
    expectRejected(result, "notYourTurn");
    if (!result.ok) expect(result.reason).toContain("Player 1");
  });

  it("actions at the wrong moment", () => {
    const rolling = atStage(newGame(), { type: "awaitingRoll" });
    const buying = atStage(newGame(), { type: "awaitingBuyDecision", tileIndex: 1 });
    const ending = readyToEnd();

    expectRejected(applyAction(rolling, "p1", END_TURN), "wrongStage");
    expectRejected(applyAction(rolling, "p1", { type: "buy" }), "wrongStage");
    expectRejected(applyAction(rolling, "p1", { type: "decline" }), "wrongStage");
    expectRejected(applyAction(buying, "p1", { type: "roll" }), "wrongStage");
    expectRejected(applyAction(buying, "p1", END_TURN), "wrongStage");
    expectRejected(applyAction(ending, "p1", { type: "roll" }), "wrongStage");
    expectRejected(applyAction(ending, "p1", { type: "payJailFine" }), "wrongStage");
  });

  it("jail actions when they don't apply", () => {
    const game = newGame();
    expectRejected(applyAction(game, "p1", { type: "payJailFine" }), "notAllowed");
    expectRejected(applyAction(game, "p1", { type: "useJailCard" }), "notAllowed");

    game.players[0]!.inJail = true;
    game.players[0]!.cash = JAIL_FINE - 1;
    expectRejected(applyAction(game, "p1", { type: "payJailFine" }), "notAllowed");
    expectRejected(applyAction(game, "p1", { type: "useJailCard" }), "notAllowed");
  });
});

describe("applyAction never changes the state it is given", () => {
  it("leaves a frozen state untouched on success and on rejection", () => {
    const game = deepFreeze(readyToEnd());
    const before = JSON.stringify(game);

    expect(() => applyAction(game, "p1", END_TURN)).not.toThrow();
    applyAction(game, "p2", END_TURN);
    applyAction(game, "p1", { type: "roll" });

    expect(JSON.stringify(game)).toBe(before);
  });

  it("returns a new state that shares no data with the old one", () => {
    const game = readyToEnd();
    const { state } = expectOk(applyAction(game, "p1", END_TURN));

    state.players[0]!.cash = 0;
    state.properties[1]!.owner = "p1";
    state.settings.startingCash = 1;

    expect(game.players[0]!.cash).toBe(1500);
    expect(game.properties[1]!.owner).toBeNull();
    expect(game.settings.startingCash).toBe(1500);
  });
});

describe("availableActions", () => {
  it("lists only what the current player can do now", () => {
    expect(availableActions(readyToEnd(), "p1")).toEqual(["endTurn", "declareBankruptcy", "offerTrade"]);
  });

  it("lists nothing for other players or once the game is over", () => {
    expect(availableActions(readyToEnd(), "p2")).toEqual([]);
    expect(availableActions({ ...readyToEnd(), status: "finished" }, "p1")).toEqual([]);
  });
});

describe("actionRejection", () => {
  const ROYAL_HEIGHTS = tileNamed("Royal Heights");

  it("is null when the action is allowed", () => {
    expect(actionRejection(readyToEnd(), "p1", END_TURN)).toBeNull();
  });

  it("gives the same rejection as applyAction, without applying anything", () => {
    const game = atStage(newGame(3), { type: "awaitingBuyDecision", tileIndex: ROYAL_HEIGHTS });
    game.players[0]!.cash = 120;
    deepFreeze(game);

    const cases: [string, GameAction][] = [
      ["p1", { type: "buy" }],
      ["p2", { type: "buy" }],
      ["p1", END_TURN],
      ["p1", { type: "payJailFine" }],
      ["nobody", { type: "decline" }],
      ["p1", { type: "fly" } as unknown as GameAction],
    ];
    for (const [playerId, action] of cases) {
      const result = applyAction(game, playerId, action);
      if (result.ok) throw new Error(`Expected ${action.type} by ${playerId} to be rejected`);
      expect(actionRejection(game, playerId, action)).toEqual({ code: result.code, reason: result.reason });
    }
  });

  it("explains a purchase the player can't afford", () => {
    const game = atStage(newGame(3), { type: "awaitingBuyDecision", tileIndex: ROYAL_HEIGHTS });
    game.players[0]!.cash = 120;
    expect(actionRejection(game, "p1", { type: "buy" })).toEqual({
      code: "notAllowed",
      reason: "You need $400 to buy Royal Heights and you have $120",
    });
  });
});

describe("plainAction", () => {
  it("keeps every field an action has, and no other", () => {
    const side = { cash: 5, tiles: [1, 3], jailCards: 1 };
    const fields: Record<GameActionType, object> = {
      roll: {}, buy: {}, decline: {}, payJailFine: {}, useJailCard: {}, endTurn: {}, payTaxFlat: {}, payTaxPercent: {}, declareBankruptcy: {},
      closeAuction: {}, voteKick: {},
      build: { tileIndex: 1 }, sellBuilding: { tileIndex: 1 }, mortgage: { tileIndex: 1 }, unmortgage: { tileIndex: 1 },
      bid: { amount: 20 },
      offerTrade: { to: "p2", give: side, get: side }, counterTrade: { offerId: 1, give: side, get: side },
      acceptTrade: { offerId: 1 }, declineTrade: { offerId: 1 }, cancelTrade: { offerId: 1 },
      removePlayer: { playerId: "p2", reason: "idle" }, openKick: { playerId: "p2" },
    };
    for (const [type, own] of Object.entries(fields)) {
      const action = { type, ...own } as GameAction;
      expect(isGameAction(action), type).toBe(true);
      expect(plainAction({ ...action, junk: "x" } as unknown as GameAction), type).toEqual(action);
    }
  });
});

describe("isGameAction", () => {
  it("accepts known actions and rejects anything else", () => {
    expect(isGameAction({ type: "roll" })).toBe(true);
    expect(isGameAction({ type: "endTurn" })).toBe(true);
    expect(isGameAction({ type: "teleport" })).toBe(false);
    expect(isGameAction(undefined)).toBe(false);
    expect(isGameAction([])).toBe(false);
  });

  it("requires a tile on the board for tile actions", () => {
    expect(isGameAction({ type: "build", tileIndex: 1 })).toBe(true);
    expect(isGameAction({ type: "build", tileIndex: 39 })).toBe(true);
    expect(isGameAction({ type: "build" })).toBe(false);
    expect(isGameAction({ type: "build", tileIndex: 40 })).toBe(false);
    expect(isGameAction({ type: "build", tileIndex: -1 })).toBe(false);
    expect(isGameAction({ type: "build", tileIndex: 1.5 })).toBe(false);
    expect(isGameAction({ type: "build", tileIndex: "1" })).toBe(false);
  });

  it("makes applyAction reject a tile action without a tile", () => {
    const result = applyAction(readyToEnd(), "p1", { type: "build" } as unknown as GameAction);

    expectRejected(result, "invalidAction");
  });
});

describe("clonePlain", () => {
  it("makes a deep copy", () => {
    const original = { a: [1, { b: 2 }], c: { d: null as null | number } };
    const copy = clonePlain(original);

    expect(copy).toEqual(original);
    expect(copy.a).not.toBe(original.a);
    expect(copy.a[1]).not.toBe(original.a[1]);
    expect(copy.c).not.toBe(original.c);
  });
});
