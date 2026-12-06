import { describe, expect, it } from "vitest";
import {
  actionRejection,
  applyAction,
  availableActions,
  isGameAction,
  pendingTrade,
  type GameAction,
  type GameState,
  type TradeSide,
} from "../index.js";
import { atStage, deepFreeze, giveSet, newGame, play, playAs, withRolls } from "../testUtils.js";

const MUDBROOK = 1; // brown, $60
const CLAYTON_ROW = 3; // brown, $60
const SEABREEZE = 6; // light blue, $100
const NORTH_STATION = 5; // station, $200

const side = (parts: Partial<TradeSide> = {}): TradeSide => ({ cash: 0, tiles: [], jailCards: 0, ...parts });
const offer = (to: string, give: Partial<TradeSide>, get: Partial<TradeSide> = {}): GameAction => ({
  type: "offerTrade",
  to,
  give: side(give),
  get: side(get),
});

/** p1 owns Mudbrook and North Station, p2 owns Clayton Row and Seabreeze; p1 is about to roll. */
function trading(): GameState {
  const game = newGame(3);
  game.properties[MUDBROOK]!.owner = "p1";
  game.properties[NORTH_STATION]!.owner = "p1";
  game.properties[CLAYTON_ROW]!.owner = "p2";
  game.properties[SEABREEZE]!.owner = "p2";
  return game;
}

/** `trading()` with p1's offer of Mudbrook for $100 open, waiting for p2. */
function open(): GameState {
  return playAs(trading(), "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 })).state;
}

describe("making an offer", () => {
  it("opens the offer and waits for the answer", () => {
    const { state, events } = playAs(trading(), "p1", offer("p2", { tiles: [MUDBROOK], cash: 20 }, { tiles: [CLAYTON_ROW] }));

    expect(state.turn.stage).toEqual({
      type: "trade",
      offer: {
        from: "p1",
        to: "p2",
        give: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
        get: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
      },
      resume: "awaitingRoll",
    });
    expect(events).toEqual([
      {
        type: "tradeOffered",
        from: "p1",
        to: "p2",
        give: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
        get: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
      },
    ]);
    expect(pendingTrade(state)?.resume).toBe("awaitingRoll");
  });

  it("changes nothing else: no cash, owner or turn", () => {
    const before = trading();
    const { state } = playAs(before, "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 }));

    expect(state.players).toEqual(before.players);
    expect(state.properties).toEqual(before.properties);
    expect(state.currentPlayerIndex).toBe(0);
  });

  it("works after moving too, and goes back to waiting to end the turn", () => {
    // p1 rolls onto Clayton Row, which p2 owns: p1 pays rent and waits to end the turn.
    let state = play(withRolls(trading(), [1, 2]), "roll").state;
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    state = playAs(state, "p1", offer("p2", { cash: 5 })).state;

    expect(pendingTrade(state)?.resume).toBe("awaitingEndTurn");
    expect(playAs(state, "p2", { type: "declineTrade" }).state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("works for a player in jail", () => {
    const game = trading();
    Object.assign(game.players[0]!, { inJail: true, position: 10 });

    expect(playAs(game, "p1", offer("p2", { cash: 5 })).state.turn.stage.type).toBe("trade");
  });

  it("can be a gift or a request", () => {
    expect(playAs(trading(), "p1", offer("p2", { cash: 50 })).state.turn.stage.type).toBe("trade");
    expect(playAs(trading(), "p1", offer("p2", {}, { tiles: [SEABREEZE] })).state.turn.stage.type).toBe("trade");
  });

  it("is listed for the current player only, and only with someone to trade with", () => {
    const game = trading();

    expect(availableActions(game, "p1")).toContain("offerTrade");
    expect(availableActions(game, "p2")).not.toContain("offerTrade");
    game.players[1]!.bankrupt = true;
    game.players[2]!.bankrupt = true;
    expect(availableActions(game, "p1")).not.toContain("offerTrade");
  });

  it("is listed even for a player with nothing, as long as the other has something", () => {
    const game = trading();
    Object.assign(game.players[0]!, { cash: 0 });
    for (const index of [MUDBROOK, NORTH_STATION]) game.properties[index]!.owner = null;

    expect(availableActions(game, "p1")).toContain("offerTrade");
  });
});

describe("offers that are refused", () => {
  const refused = (state: GameState, action: GameAction, reason: string, code = "notAllowed") => {
    expect(applyAction(state, "p1", action)).toMatchObject({ ok: false, code });
    expect(actionRejection(state, "p1", action)?.reason).toBe(reason);
  };

  it("with nothing in it", () => {
    refused(trading(), offer("p2", {}), "Offer or ask for something");
  });

  it("to yourself, a stranger or a bankrupt player", () => {
    refused(trading(), offer("p1", { cash: 5 }), "You can't trade with yourself");
    refused(trading(), offer("nobody", { cash: 5 }), "That player is not in the game");
    const game = trading();
    game.players[1]!.bankrupt = true;
    refused(game, offer("p2", { cash: 5 }), "That player is not in the game");
  });

  it("with more cash than the giver has", () => {
    refused(trading(), offer("p2", { cash: 1501 }), "Player 1 has $1500 and can't give $1501");
    refused(trading(), offer("p2", {}, { cash: 2000 }), "Player 2 has $1500 and can't give $2000");
  });

  it("with a negative amount", () => {
    refused(trading(), offer("p2", { cash: -5 }, { cash: 5 }), "A trade can't contain a negative amount");
    refused(trading(), offer("p2", { jailCards: -1 }, { cash: 5 }), "A trade can't contain a negative amount");
  });

  it("with a tile the giver doesn't own", () => {
    refused(trading(), offer("p2", { tiles: [CLAYTON_ROW] }), "Player 1 doesn't own Clayton Row");
    refused(trading(), offer("p2", {}, { tiles: [MUDBROOK] }), "Player 2 doesn't own Mudbrook");
    refused(trading(), offer("p2", { tiles: [9] }), "Player 1 doesn't own Lagoon Street");
  });

  it("with a tile that can't be owned, or the same tile twice", () => {
    refused(trading(), offer("p2", { tiles: [0] }), "Start can't be traded: only properties, stations and utilities can");
    refused(trading(), offer("p2", { tiles: [MUDBROOK, MUDBROOK] }), "A tile is in the trade twice");
  });

  it("with more jail cards than the giver holds", () => {
    const game = trading();
    game.players[0]!.jailCards = ["chance"];

    refused(game, offer("p2", { jailCards: 2 }), "Player 1 has 1 jail card and can't give 2");
    refused(game, offer("p2", {}, { jailCards: 1 }), "Player 2 has 0 jail cards and can't give 1");
  });

  it("with a tile from a colour set that has buildings, either side's", () => {
    const game = trading();
    giveSet(game, "p1", [MUDBROOK, CLAYTON_ROW]);
    game.properties[MUDBROOK]!.buildings = 1;
    const reason = "can't be traded: sell the buildings on the brown set first";

    refused(game, offer("p2", { tiles: [CLAYTON_ROW] }), `Clayton Row ${reason}`);
    refused(game, offer("p2", { tiles: [MUDBROOK] }), `Mudbrook ${reason}`);
    // Even the other tile of a set held by someone else.
    const other = trading();
    other.properties[CLAYTON_ROW]!.buildings = 1;
    refused(other, offer("p2", { cash: 1 }, { tiles: [CLAYTON_ROW] }), `Clayton Row ${reason}`);
  });

  it("allows mortgaged tiles, which stay mortgaged", () => {
    const game = trading();
    game.properties[MUDBROOK]!.mortgaged = true;

    expect(playAs(game, "p1", offer("p2", { tiles: [MUDBROOK] })).state.turn.stage.type).toBe("trade");
  });

  it("at the wrong moment", () => {
    for (const stage of [
      { type: "awaitingBuyDecision", tileIndex: 9 },
      { type: "awaitingTaxChoice", tileIndex: 4 },
      { type: "auction", tileIndex: 9, highBid: 0, highBidderId: null },
    ] as const) {
      expect(applyAction(atStage(trading(), stage), "p1", offer("p2", { cash: 5 }))).toMatchObject({
        ok: false,
        code: "wrongStage",
      });
    }
  });

  it("from a player whose turn it isn't", () => {
    expect(applyAction(trading(), "p2", offer("p1", { cash: 5 }))).toMatchObject({ ok: false, code: "notYourTurn" });
  });

  it("while another offer is open", () => {
    expect(applyAction(open(), "p1", offer("p3", { cash: 5 }))).toMatchObject({ ok: false, code: "wrongStage" });
  });
});

describe("while an offer is open", () => {
  it("the game waits: no rolling, ending the turn, building or mortgaging", () => {
    const state = open();

    for (const action of [{ type: "roll" }, { type: "endTurn" }, { type: "mortgage", tileIndex: MUDBROOK }, { type: "build", tileIndex: MUDBROOK }] as GameAction[]) {
      expect(applyAction(state, "p1", action)).toMatchObject({ ok: false, code: "wrongStage" });
    }
    expect(applyAction(state, "p2", { type: "roll" })).toMatchObject({ ok: false, code: "notYourTurn" });
  });

  it("offers answers to the player it is made to, and cancel to the one who made it", () => {
    const state = open();

    expect(availableActions(state, "p2")).toEqual(["acceptTrade", "declineTrade", "counterTrade"]);
    expect(availableActions(state, "p1")).toEqual(["cancelTrade"]);
    expect(availableActions(state, "p3")).toEqual([]);
  });

  it("lets nobody else answer or cancel", () => {
    const state = open();

    expect(actionRejection(state, "p1", { type: "acceptTrade" })?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(state, "p3", { type: "declineTrade" })?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(state, "p2", { type: "cancelTrade" })?.reason).toBe("Only the player who made the offer can cancel it");
    expect(actionRejection(state, "p3", { type: "cancelTrade" })?.reason).toBe("Only the player who made the offer can cancel it");
  });

  it("has no answers when there is no offer", () => {
    for (const type of ["acceptTrade", "declineTrade", "cancelTrade"] as const) {
      expect(applyAction(trading(), "p2", { type })).toMatchObject({ ok: false, code: "wrongStage" });
    }
  });
});

describe("accepting", () => {
  it("hands over tiles and cash both ways at once", () => {
    const state = playAs(
      trading(),
      "p1",
      offer("p2", { tiles: [MUDBROOK], cash: 30 }, { tiles: [CLAYTON_ROW], cash: 10 }),
    ).state;
    const { state: after, events } = playAs(state, "p2", { type: "acceptTrade" });

    expect(after.properties[MUDBROOK]!.owner).toBe("p2");
    expect(after.properties[CLAYTON_ROW]!.owner).toBe("p1");
    expect(after.properties[NORTH_STATION]!.owner).toBe("p1");
    expect(after.players.map((p) => p.cash)).toEqual([1500 - 30 + 10, 1500 + 30 - 10, 1500]);
    expect(events).toEqual([
      {
        type: "tradeAccepted",
        from: "p1",
        to: "p2",
        give: { cash: 30, tiles: [MUDBROOK], jailCards: 0 },
        get: { cash: 10, tiles: [CLAYTON_ROW], jailCards: 0 },
      },
      { type: "payment", from: "p1", to: "p2", amount: 30, reason: "trade" },
      { type: "payment", from: "p2", to: "p1", amount: 10, reason: "trade" },
    ]);
  });

  it("goes back to waiting for the roll or the end of the turn, on the same player's turn", () => {
    const { state } = playAs(open(), "p2", { type: "acceptTrade" });

    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(state.currentPlayerIndex).toBe(0);
    expect(availableActions(state, "p1")).toContain("roll");
  });

  it("moves jail cards, the first ones held", () => {
    const game = trading();
    game.players[0]!.jailCards = ["chance", "chest"];
    const state = playAs(game, "p1", offer("p2", { jailCards: 1 }, { cash: 20 })).state;
    const { state: after } = playAs(state, "p2", { type: "acceptTrade" });

    expect(after.players[0]!.jailCards).toEqual(["chest"]);
    expect(after.players[1]!.jailCards).toEqual(["chance"]);
  });

  it("takes a mortgaged tile with its mortgage still on", () => {
    const game = trading();
    game.properties[MUDBROOK]!.mortgaged = true;
    const state = playAs(game, "p1", offer("p2", { tiles: [MUDBROOK] })).state;

    expect(playAs(state, "p2", { type: "acceptTrade" }).state.properties[MUDBROOK]).toEqual({
      owner: "p2",
      buildings: 0,
      mortgaged: true,
    });
  });

  it("can be a gift, or a request", () => {
    const gift = playAs(playAs(trading(), "p1", offer("p2", { cash: 50 })).state, "p2", { type: "acceptTrade" }).state;
    expect(gift.players.map((p) => p.cash)).toEqual([1450, 1550, 1500]);

    const request = playAs(playAs(trading(), "p1", offer("p2", {}, { tiles: [SEABREEZE] })).state, "p2", { type: "acceptTrade" }).state;
    expect(request.properties[SEABREEZE]!.owner).toBe("p1");
  });

  it("gives the buyer a whole set, so the rent doubles", () => {
    // p1 has Mudbrook; p2 gives Clayton Row for cash. Mudbrook's base rent is $2, Clayton Row's $4.
    const state = playAs(trading(), "p1", offer("p2", { cash: 100 }, { tiles: [CLAYTON_ROW] })).state;
    const { state: after } = playAs(state, "p2", { type: "acceptTrade" });
    const landing = play(withRolls(atStage({ ...after, currentPlayerIndex: 2 }, { type: "awaitingRoll" }), [1, 2]), "roll");

    // p3 lands on Clayton Row: double the $4 base rent, because p1 now owns the brown set.
    expect(landing.state.players[2]!.cash).toBe(1500 - 8);
  });

  it("isn't income for Income Tax", () => {
    const state = playAs(trading(), "p1", offer("p2", { cash: 100 })).state;
    const { state: after } = playAs(state, "p2", { type: "acceptTrade" });

    expect(after.players.map((p) => p.incomeThisRound)).toEqual([0, 0, 0]);
  });

  it("checks the offer again, in case something changed", () => {
    const state = open();
    state.properties[MUDBROOK]!.owner = "p3"; // not possible in play: the game waits, but accepting still checks

    expect(actionRejection(state, "p2", { type: "acceptTrade" })).toEqual({
      code: "notAllowed",
      reason: "Player 1 doesn't own Mudbrook",
    });
    const poor = open();
    poor.players[1]!.cash = 50;
    expect(actionRejection(poor, "p2", { type: "acceptTrade" })?.reason).toBe("Player 2 has $50 and can't give $100");
  });
});

describe("declining and cancelling", () => {
  it("leave everything as it was and go back to waiting for the turn", () => {
    const before = trading();
    for (const [playerId, type] of [["p2", "declineTrade"], ["p1", "cancelTrade"]] as const) {
      const opened = playAs(before, "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 })).state;
      const { state, events } = playAs(opened, playerId, { type });

      expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
      expect(state.players).toEqual(before.players);
      expect(state.properties).toEqual(before.properties);
      expect(events).toEqual([{ type: type === "declineTrade" ? "tradeDeclined" : "tradeCancelled", from: "p1", to: "p2" }]);
    }
  });

  it("let the same player offer again", () => {
    const state = playAs(open(), "p2", { type: "declineTrade" }).state;

    expect(availableActions(state, "p1")).toContain("offerTrade");
    expect(playAs(state, "p1", offer("p3", { cash: 5 })).state.turn.stage.type).toBe("trade");
  });
});

describe("countering", () => {
  it("turns the offer round: the answering player now offers, and the first one answers", () => {
    const { state, events } = playAs(open(), "p2", {
      type: "counterTrade",
      give: side({ tiles: [CLAYTON_ROW] }),
      get: side({ tiles: [MUDBROOK], cash: 20 }),
    });

    expect(state.turn.stage).toEqual({
      type: "trade",
      offer: {
        from: "p2",
        to: "p1",
        give: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
        get: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
      },
      resume: "awaitingRoll",
    });
    expect(events).toEqual([
      {
        type: "tradeCountered",
        from: "p2",
        to: "p1",
        give: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
        get: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
      },
    ]);
    expect(availableActions(state, "p1")).toEqual(["acceptTrade", "declineTrade", "counterTrade"]);
    expect(availableActions(state, "p2")).toEqual(["cancelTrade"]);
  });

  it("can be accepted by the first player: p2 gives and p1 gets", () => {
    const countered = playAs(open(), "p2", {
      type: "counterTrade",
      give: side({ tiles: [CLAYTON_ROW] }),
      get: side({ tiles: [MUDBROOK] }),
    }).state;
    const { state, events } = playAs(countered, "p1", { type: "acceptTrade" });

    expect(state.properties[CLAYTON_ROW]!.owner).toBe("p1");
    expect(state.properties[MUDBROOK]!.owner).toBe("p2");
    expect(events[0]).toMatchObject({ type: "tradeAccepted", from: "p2", to: "p1" });
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(state.currentPlayerIndex).toBe(0);
  });

  it("can go back and forth, and the one who countered can cancel", () => {
    let state = playAs(open(), "p2", { type: "counterTrade", give: side({ cash: 5 }), get: side({ tiles: [MUDBROOK] }) }).state;
    state = playAs(state, "p1", { type: "counterTrade", give: side({ tiles: [MUDBROOK] }), get: side({ cash: 50 }) }).state;

    expect(pendingTrade(state)?.offer).toMatchObject({ from: "p1", to: "p2" });
    expect(playAs(state, "p1", { type: "cancelTrade" }).state.turn.stage).toEqual({ type: "awaitingRoll" });
  });

  it("must hold up like any offer", () => {
    const state = open();
    const counter = (give: Partial<TradeSide>, get: Partial<TradeSide>): GameAction => ({
      type: "counterTrade",
      give: side(give),
      get: side(get),
    });

    expect(actionRejection(state, "p2", counter({}, {}))?.reason).toBe("Offer or ask for something");
    expect(actionRejection(state, "p2", counter({ tiles: [MUDBROOK] }, {}))?.reason).toBe("Player 2 doesn't own Mudbrook");
    expect(actionRejection(state, "p2", counter({ cash: 9999 }, {}))?.reason).toBe("Player 2 has $1500 and can't give $9999");
  });

  it("is for the player the offer is made to only", () => {
    const counter: GameAction = { type: "counterTrade", give: side({ cash: 5 }), get: side({ cash: 6 }) };

    expect(actionRejection(open(), "p1", counter)?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(open(), "p3", counter)?.reason).toBe("Waiting for Player 2 to answer");
  });
});

describe("network input", () => {
  it("is checked before use", () => {
    expect(isGameAction({ type: "offerTrade", to: "p2", give: side({ cash: 5 }), get: side() })).toBe(true);
    expect(isGameAction({ type: "counterTrade", give: side(), get: side({ tiles: [3] }) })).toBe(true);
    for (const type of ["acceptTrade", "declineTrade", "cancelTrade"]) expect(isGameAction({ type })).toBe(true);

    for (const bad of [
      { type: "offerTrade" },
      { type: "offerTrade", to: 2, give: side(), get: side() },
      { type: "offerTrade", to: "p2", give: side({ cash: 1.5 }), get: side() },
      { type: "offerTrade", to: "p2", give: side({ tiles: [40] }), get: side() },
      { type: "offerTrade", to: "p2", give: side({ tiles: [-1] }), get: side() },
      { type: "offerTrade", to: "p2", give: { cash: 1, tiles: "3", jailCards: 0 }, get: side() },
      { type: "offerTrade", to: "p2", give: side(), get: { cash: 1 } },
      { type: "counterTrade", give: side() },
    ]) {
      expect(isGameAction(bad)).toBe(false);
    }
    expect(applyAction(trading(), "p1", { type: "offerTrade", to: "p2", give: { cash: 1.5, tiles: [], jailCards: 0 }, get: side() })).toMatchObject({
      ok: false,
      code: "invalidAction",
    });
  });
});

describe("the engine keeps the old state safe", () => {
  it("doesn't change the state it is given, and the offer doesn't share the action's arrays", () => {
    const game = deepFreeze(trading());
    const action = offer("p2", { tiles: [MUDBROOK] }, { cash: 100 });
    const result = applyAction(game, "p1", action);

    expect(result.ok).toBe(true);
    if (!result.ok || result.state.turn.stage.type !== "trade") throw new Error("expected an open offer");
    expect(result.state.turn.stage.offer.give.tiles).not.toBe((action as { give: TradeSide }).give.tiles);
    const state = deepFreeze(result.state);
    expect(() => applyAction(state, "p2", { type: "acceptTrade" })).not.toThrow();
    expect(() => applyAction(state, "p2", { type: "declineTrade" })).not.toThrow();
  });
});
