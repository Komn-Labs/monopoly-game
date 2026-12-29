import { describe, expect, it } from "vitest";
import {
  actionOffers,
  actionRejection,
  applyAction,
  availableActions,
  findOffer,
  isGameAction,
  type GameAction,
  type GameState,
  type TradeSide,
} from "../index.js";
import { atStage, deepFreeze, giveSet, newGame, play, playAs, withRolls } from "../testUtils.js";

const MUDBROOK = 1; // brown, $60
const CLAYTON_ROW = 3; // brown, $70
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

/** `trading()` with p1's offer of Mudbrook for $100 waiting for p2, as offer 1. */
function open(): GameState {
  return playAs(trading(), "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 })).state;
}

const accept = (offerId = 1): GameAction => ({ type: "acceptTrade", offerId });
const decline = (offerId = 1): GameAction => ({ type: "declineTrade", offerId });
const cancel = (offerId = 1): GameAction => ({ type: "cancelTrade", offerId });
const counter = (give: Partial<TradeSide>, get: Partial<TradeSide>, offerId = 1): GameAction => ({
  type: "counterTrade",
  offerId,
  give: side(give),
  get: side(get),
});

/** The trade actions in a list of available actions. */
const answers = (state: GameState, playerId: string) =>
  availableActions(state, playerId).filter((type) => ["acceptTrade", "declineTrade", "counterTrade", "cancelTrade"].includes(type));

describe("making an offer", () => {
  it("puts it on the waiting list with its own id", () => {
    const { state, events } = playAs(trading(), "p1", offer("p2", { tiles: [MUDBROOK], cash: 20 }, { tiles: [CLAYTON_ROW] }));
    const sent = {
      from: "p1",
      to: "p2",
      give: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
      get: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
    };

    expect(state.offers).toEqual([{ id: 1, ...sent }]);
    expect(state.nextOfferId).toBe(2);
    expect(events).toEqual([{ type: "tradeOffered", offerId: 1, ...sent }]);
    expect(findOffer(state, 1)).toEqual({ id: 1, ...sent });
    expect(findOffer(state, 2)).toBeUndefined();
  });

  it("changes nothing else: no cash, owner, turn or what it waits for", () => {
    const before = trading();
    const { state } = playAs(before, "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 }));

    expect(state.players).toEqual(before.players);
    expect(state.properties).toEqual(before.properties);
    expect(state.turn).toEqual(before.turn);
    expect(state.currentPlayerIndex).toBe(0);
  });

  it("works after moving too", () => {
    // p1 rolls onto Clayton Row, which p2 owns: p1 pays rent and waits to end the turn.
    let state = play(withRolls(trading(), [1, 2]), "roll").state;
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    state = playAs(state, "p1", offer("p2", { cash: 5 })).state;

    expect(state.offers).toHaveLength(1);
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("works for a player in jail", () => {
    const game = trading();
    Object.assign(game.players[0]!, { inJail: true, position: 10 });

    expect(playAs(game, "p1", offer("p2", { cash: 5 })).state.offers).toHaveLength(1);
  });

  it("can be a gift or a request", () => {
    expect(playAs(trading(), "p1", offer("p2", { cash: 50 })).state.offers).toHaveLength(1);
    expect(playAs(trading(), "p1", offer("p2", {}, { tiles: [SEABREEZE] })).state.offers).toHaveLength(1);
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
    refused(trading(), offer("p2", { cash: 1501 }), "Player 1 has $1,500 and can't give $1,501");
    refused(trading(), offer("p2", {}, { cash: 2000 }), "Player 2 has $1,500 and can't give $2,000");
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

    expect(playAs(game, "p1", offer("p2", { tiles: [MUDBROOK] })).state.offers).toHaveLength(1);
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

  it("with no cash asked of a player who owes money", () => {
    const game = trading();
    game.players[1]!.cash = 0;
    game.debts.push({ from: "p2", to: "bank", amount: 20, reason: "tax" });

    // They can still give a tile or receive money; only cash they don't have is refused.
    expect(playAs(game, "p1", offer("p2", { cash: 50 }, { tiles: [CLAYTON_ROW] })).state.offers).toHaveLength(1);
    refused(game, offer("p2", {}, { cash: 1 }), "Player 2 has $0 and can't give $1");
  });
});

describe("while offers wait", () => {
  it("the turn goes on: rolling, mortgaging and ending it", () => {
    // p1 rolls onto Lagoon Street (nobody's), declines nothing: buys it and ends the turn.
    const rolled = play(withRolls(open(), [4, 5]), "roll");
    const after = play(rolled.state, "buy", { type: "mortgage", tileIndex: NORTH_STATION }, "endTurn").state;

    expect(after.currentPlayerIndex).toBe(1);
    expect(after.offers.map((o) => o.id)).toEqual([1]);
  });

  it("more offers can be sent, to the same player or another", () => {
    let state = playAs(open(), "p1", offer("p3", { cash: 5 })).state;
    state = playAs(state, "p1", offer("p2", { cash: 7 })).state;

    expect(state.offers.map((o) => [o.id, o.to])).toEqual([
      [1, "p2"],
      [2, "p3"],
      [3, "p2"],
    ]);
    expect(actionOffers(state, "p2", "acceptTrade")).toEqual([1, 3]);
    expect(actionOffers(state, "p1", "cancelTrade")).toEqual([1, 2, 3]);
    expect(actionOffers(state, "p3", "acceptTrade")).toEqual([2]);
  });

  it("offers answers to the player it is made to, and cancel to the one who made it", () => {
    const state = open();

    expect(answers(state, "p2")).toEqual(["acceptTrade", "declineTrade", "counterTrade"]);
    expect(answers(state, "p1")).toEqual(["cancelTrade"]);
    expect(answers(state, "p3")).toEqual([]);
  });

  it("lets nobody else answer or cancel", () => {
    const state = open();

    expect(actionRejection(state, "p1", accept())?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(state, "p3", decline())?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(state, "p2", cancel())?.reason).toBe("Only the player who made the offer can cancel it");
    expect(actionRejection(state, "p3", cancel())?.reason).toBe("Only the player who made the offer can cancel it");
  });

  it("has no answers for an offer that isn't there", () => {
    for (const action of [accept(9), decline(9), cancel(9), counter({ cash: 1 }, {}, 9)]) {
      expect(actionRejection(open(), "p2", action)?.reason).toBe("That offer is no longer waiting");
    }
    expect(answers(trading(), "p2")).toEqual([]);
  });

  it("can be answered on another player's turn", () => {
    // p1 ends the turn with the offer waiting; p2 answers on their own turn, or p3's.
    for (const turn of [1, 2]) {
      const state = { ...open(), currentPlayerIndex: turn };

      expect(playAs(state, "p2", accept()).state.properties[MUDBROOK]!.owner).toBe("p2");
      expect(playAs(state, "p2", decline()).state.offers).toEqual([]);
      expect(playAs(state, "p1", cancel()).state.offers).toEqual([]);
    }
  });

  it("can be answered in the middle of a move, and the move goes on", () => {
    for (const stage of [
      { type: "awaitingBuyDecision", tileIndex: 9 },
      { type: "awaitingTaxChoice", tileIndex: 4 },
      { type: "awaitingEndTurn" },
    ] as const) {
      const { state } = playAs(atStage(open(), stage), "p2", accept());

      expect(state.properties[MUDBROOK]!.owner).toBe("p2");
      expect(state.turn.stage).toEqual(stage);
    }
  });

  it("can't be accepted during an auction, but can be declined, countered or cancelled", () => {
    const state = atStage(open(), { type: "auction", tileIndex: 9, highBid: 0, highBidderId: null });

    expect(applyAction(state, "p2", accept())).toMatchObject({ ok: false, code: "wrongStage" });
    expect(actionRejection(state, "p2", accept())?.reason).toBe(
      "You can't accept the trade now: the game is waiting for the auction to finish",
    );
    expect(answers(state, "p2")).toEqual(["declineTrade", "counterTrade"]);
    expect(playAs(state, "p2", decline()).state.offers).toEqual([]);
    expect(playAs(state, "p2", counter({ cash: 5 }, {})).state.offers).toHaveLength(1);
    expect(playAs(state, "p1", cancel()).state.offers).toEqual([]);
  });
});

describe("an offer that stops being possible", () => {
  const cancelled = (reason: string, offerId = 1) => ({ type: "tradeCancelled", offerId, from: "p1", to: "p2", reason });

  it("is cancelled when the cash is spent", () => {
    // p2 is asked for $100, has $150, and buys Lagoon Street ($120) on their turn.
    const game = open();
    game.players[1]!.cash = 150;
    const state = atStage({ ...game, currentPlayerIndex: 1 }, { type: "awaitingBuyDecision", tileIndex: 9 });
    const { state: after, events } = playAs(state, "p2", { type: "buy" });

    expect(after.offers).toEqual([]);
    expect(events.at(-1)).toEqual(cancelled("Player 2 has $30 and can't give $100"));
  });

  it("is cancelled when a tile in it changes hands, and only that offer", () => {
    // Two offers of Mudbrook, to p2 and p3, and one of cash: p2 accepts the first.
    let state = playAs(open(), "p1", offer("p3", { tiles: [MUDBROOK] })).state;
    state = playAs(state, "p1", offer("p3", { cash: 5 })).state;
    const { state: after, events } = playAs(state, "p2", accept());

    expect(after.offers.map((o) => o.id)).toEqual([3]);
    expect(events.at(-1)).toEqual({
      type: "tradeCancelled",
      offerId: 2,
      from: "p1",
      to: "p3",
      reason: "Player 1 doesn't own Mudbrook",
    });
  });

  it("is cancelled when its colour set is built on", () => {
    const game = trading();
    giveSet(game, "p1", [MUDBROOK, CLAYTON_ROW]);
    const sent = playAs(game, "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 })).state;
    const { state, events } = play(sent, { type: "build", tileIndex: CLAYTON_ROW });

    expect(state.offers).toEqual([]);
    expect(events.at(-1)).toEqual(cancelled("Mudbrook can't be traded: sell the buildings on the brown set first"));
  });

  it("is cancelled when the jail card is used", () => {
    const game = trading();
    Object.assign(game.players[0]!, { inJail: true, position: 10, jailCards: ["chance"] });
    // A held jail card is out of its deck.
    game.decks.chance = game.decks.chance.filter((id) => id !== game.decks.chance[0]);
    const sent = playAs(game, "p1", offer("p2", { jailCards: 1 })).state;
    const { state, events } = play(sent, { type: "useJailCard" });

    expect(state.offers).toEqual([]);
    expect(events.at(-1)).toEqual(cancelled("Player 1 has 0 jail cards and can't give 1"));
  });

  it("doesn't come back when it becomes possible again", () => {
    // p1 offers $50 with $55. Mortgaging Mudbrook (+$30) and paying it off (-$33) leaves $52, then $49.
    const game = trading();
    game.players[0]!.cash = 55;
    const sent = playAs(game, "p1", offer("p2", { cash: 50 })).state;
    const cycle: GameAction[] = [
      { type: "mortgage", tileIndex: MUDBROOK },
      { type: "unmortgage", tileIndex: MUDBROOK },
    ];
    const once = play(sent, ...cycle).state;
    expect(once.offers).toHaveLength(1);
    const twice = play(once, ...cycle).state;
    expect(twice.players[0]!.cash).toBe(49);
    expect(twice.offers).toEqual([]);

    expect(play(twice, { type: "mortgage", tileIndex: MUDBROOK }).state.offers).toEqual([]);
  });

  it("is not cancelled by mortgaging a tile in it", () => {
    const { state, events } = play(open(), { type: "mortgage", tileIndex: MUDBROOK });

    expect(state.offers).toHaveLength(1);
    expect(events.map((e) => e.type)).toEqual(["mortgaged", "payment"]);
    expect(playAs(state, "p2", accept()).state.properties[MUDBROOK]).toMatchObject({ owner: "p2", mortgaged: true });
  });
});

describe("accepting", () => {
  it("hands over tiles and cash both ways at once", () => {
    const state = playAs(
      trading(),
      "p1",
      offer("p2", { tiles: [MUDBROOK], cash: 30 }, { tiles: [CLAYTON_ROW], cash: 10 }),
    ).state;
    const { state: after, events } = playAs(state, "p2", accept());

    expect(after.properties[MUDBROOK]!.owner).toBe("p2");
    expect(after.properties[CLAYTON_ROW]!.owner).toBe("p1");
    expect(after.properties[NORTH_STATION]!.owner).toBe("p1");
    expect(after.players.map((p) => p.cash)).toEqual([1500 - 30 + 10, 1500 + 30 - 10, 1500]);
    expect(events).toEqual([
      {
        type: "tradeAccepted",
        offerId: 1,
        from: "p1",
        to: "p2",
        give: { cash: 30, tiles: [MUDBROOK], jailCards: 0 },
        get: { cash: 10, tiles: [CLAYTON_ROW], jailCards: 0 },
      },
      { type: "payment", from: "p1", to: "p2", amount: 30, reason: "trade" },
      { type: "payment", from: "p2", to: "p1", amount: 10, reason: "trade" },
    ]);
  });

  it("takes the offer off the list and leaves the turn as it was", () => {
    const { state } = playAs(open(), "p2", accept());

    expect(state.offers).toEqual([]);
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(state.currentPlayerIndex).toBe(0);
    expect(availableActions(state, "p1")).toContain("roll");
  });

  it("moves jail cards, the first ones held", () => {
    const game = trading();
    game.players[0]!.jailCards = ["chance", "chest"];
    const state = playAs(game, "p1", offer("p2", { jailCards: 1 }, { cash: 20 })).state;
    const { state: after } = playAs(state, "p2", accept());

    expect(after.players[0]!.jailCards).toEqual(["chest"]);
    expect(after.players[1]!.jailCards).toEqual(["chance"]);
  });

  it("takes a mortgaged tile with its mortgage still on", () => {
    const game = trading();
    game.properties[MUDBROOK]!.mortgaged = true;
    const state = playAs(game, "p1", offer("p2", { tiles: [MUDBROOK] })).state;

    expect(playAs(state, "p2", accept()).state.properties[MUDBROOK]).toEqual({
      owner: "p2",
      buildings: 0,
      mortgaged: true,
    });
  });

  it("can be a gift, or a request", () => {
    const gift = playAs(playAs(trading(), "p1", offer("p2", { cash: 50 })).state, "p2", accept()).state;
    expect(gift.players.map((p) => p.cash)).toEqual([1450, 1550, 1500]);

    const request = playAs(playAs(trading(), "p1", offer("p2", {}, { tiles: [SEABREEZE] })).state, "p2", accept()).state;
    expect(request.properties[SEABREEZE]!.owner).toBe("p1");
  });

  it("gives the buyer a whole set, so the rent doubles", () => {
    // p1 has Mudbrook; p2 gives Clayton Row for cash. Mudbrook's base rent is $2, Clayton Row's $4.
    const state = playAs(trading(), "p1", offer("p2", { cash: 100 }, { tiles: [CLAYTON_ROW] })).state;
    const { state: after } = playAs(state, "p2", accept());
    const landing = play(withRolls(atStage({ ...after, currentPlayerIndex: 2 }, { type: "awaitingRoll" }), [1, 2]), "roll");

    // p3 lands on Clayton Row: double the $4 base rent, because p1 now owns the brown set.
    expect(landing.state.players[2]!.cash).toBe(1500 - 8);
  });

  it("counts the cash received as income for Income Tax, and nothing for tiles", () => {
    const state = playAs(trading(), "p1", offer("p2", { cash: 100 })).state;
    const { state: after } = playAs(state, "p2", accept());

    // On top of the starting money of the first round: p2 received $100.
    expect(after.players.map((p) => p.incomeThisRound)).toEqual([1500, 1600, 1500]);
  });

  it("checks the offer again, in case something changed", () => {
    const state = open();
    state.properties[MUDBROOK]!.owner = "p3"; // not possible in play, where it would have been cancelled

    expect(actionRejection(state, "p2", accept())).toEqual({
      code: "notAllowed",
      reason: "Player 1 doesn't own Mudbrook",
    });
    const poor = open();
    poor.players[1]!.cash = 50;
    expect(actionRejection(poor, "p2", accept())?.reason).toBe("Player 2 has $50 and can't give $100");
  });
});

describe("declining and cancelling", () => {
  it("take the offer off the list and change nothing else", () => {
    const before = trading();
    for (const [playerId, action, type] of [
      ["p2", decline(), "tradeDeclined"],
      ["p1", cancel(), "tradeCancelled"],
    ] as const) {
      const sent = playAs(before, "p1", offer("p2", { tiles: [MUDBROOK] }, { cash: 100 })).state;
      const { state, events } = playAs(sent, playerId, action);

      expect(state.offers).toEqual([]);
      expect(state.turn).toEqual(before.turn);
      expect(state.players).toEqual(before.players);
      expect(state.properties).toEqual(before.properties);
      expect(events).toEqual([{ type, offerId: 1, from: "p1", to: "p2" }]);
    }
  });

  it("leave the other offers, and never reuse an id", () => {
    let state = playAs(open(), "p1", offer("p3", { cash: 5 })).state;
    state = playAs(state, "p2", decline()).state;
    expect(state.offers.map((o) => o.id)).toEqual([2]);

    state = playAs(state, "p1", offer("p2", { cash: 5 })).state;
    expect(state.offers.map((o) => o.id)).toEqual([2, 3]);
  });
});

describe("countering", () => {
  it("replaces the offer with one the other way round, under a new id", () => {
    const { state, events } = playAs(open(), "p2", counter({ tiles: [CLAYTON_ROW] }, { tiles: [MUDBROOK], cash: 20 }));
    const reply = {
      from: "p2",
      to: "p1",
      give: { cash: 0, tiles: [CLAYTON_ROW], jailCards: 0 },
      get: { cash: 20, tiles: [MUDBROOK], jailCards: 0 },
    };

    expect(state.offers).toEqual([{ id: 2, ...reply }]);
    expect(events).toEqual([{ type: "tradeCountered", offerId: 2, replaces: 1, ...reply }]);
    expect(answers(state, "p1")).toEqual(["acceptTrade", "declineTrade", "counterTrade"]);
    expect(answers(state, "p2")).toEqual(["cancelTrade"]);
    // An answer meant for the old offer can't land on the new one.
    expect(actionRejection(state, "p1", accept(1))?.reason).toBe("That offer is no longer waiting");
  });

  it("can be accepted by the first player: p2 gives and p1 gets", () => {
    const countered = playAs(open(), "p2", counter({ tiles: [CLAYTON_ROW] }, { tiles: [MUDBROOK] })).state;
    const { state, events } = playAs(countered, "p1", accept(2));

    expect(state.properties[CLAYTON_ROW]!.owner).toBe("p1");
    expect(state.properties[MUDBROOK]!.owner).toBe("p2");
    expect(events[0]).toMatchObject({ type: "tradeAccepted", offerId: 2, from: "p2", to: "p1" });
    expect(state.currentPlayerIndex).toBe(0);
  });

  it("can go back and forth, and the one who countered can cancel", () => {
    let state = playAs(open(), "p2", counter({ cash: 5 }, { tiles: [MUDBROOK] })).state;
    state = playAs(state, "p1", counter({ tiles: [MUDBROOK] }, { cash: 50 }, 2)).state;

    expect(state.offers).toMatchObject([{ id: 3, from: "p1", to: "p2" }]);
    expect(playAs(state, "p1", cancel(3)).state.offers).toEqual([]);
  });

  it("must hold up like any offer", () => {
    const state = open();

    expect(actionRejection(state, "p2", counter({}, {}))?.reason).toBe("Offer or ask for something");
    expect(actionRejection(state, "p2", counter({ tiles: [MUDBROOK] }, {}))?.reason).toBe("Player 2 doesn't own Mudbrook");
    expect(actionRejection(state, "p2", counter({ cash: 9999 }, {}))?.reason).toBe("Player 2 has $1,500 and can't give $9,999");
  });

  it("is for the player the offer is made to only", () => {
    expect(actionRejection(open(), "p1", counter({ cash: 5 }, { cash: 6 }))?.reason).toBe("Waiting for Player 2 to answer");
    expect(actionRejection(open(), "p3", counter({ cash: 5 }, { cash: 6 }))?.reason).toBe("Waiting for Player 2 to answer");
  });
});

describe("network input", () => {
  it("is checked before use", () => {
    expect(isGameAction({ type: "offerTrade", to: "p2", give: side({ cash: 5 }), get: side() })).toBe(true);
    expect(isGameAction({ type: "counterTrade", offerId: 1, give: side(), get: side({ tiles: [3] }) })).toBe(true);
    for (const type of ["acceptTrade", "declineTrade", "cancelTrade"]) {
      expect(isGameAction({ type, offerId: 1 })).toBe(true);
      expect(isGameAction({ type })).toBe(false);
      expect(isGameAction({ type, offerId: "1" })).toBe(false);
      expect(isGameAction({ type, offerId: 1.5 })).toBe(false);
    }

    for (const bad of [
      { type: "offerTrade" },
      { type: "offerTrade", to: 2, give: side(), get: side() },
      { type: "offerTrade", to: "p2", give: side({ cash: 1.5 }), get: side() },
      { type: "offerTrade", to: "p2", give: side({ tiles: [40] }), get: side() },
      { type: "offerTrade", to: "p2", give: side({ tiles: [-1] }), get: side() },
      { type: "offerTrade", to: "p2", give: { cash: 1, tiles: "3", jailCards: 0 }, get: side() },
      { type: "offerTrade", to: "p2", give: side(), get: { cash: 1 } },
      { type: "counterTrade", offerId: 1, give: side() },
      { type: "counterTrade", give: side(), get: side() },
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
    if (!result.ok) throw new Error("expected the offer to be sent");
    expect(result.state.offers[0]!.give.tiles).not.toBe((action as { give: TradeSide }).give.tiles);
    const state = deepFreeze(result.state);
    expect(() => applyAction(state, "p2", accept())).not.toThrow();
    expect(() => applyAction(state, "p2", decline())).not.toThrow();
  });
});
