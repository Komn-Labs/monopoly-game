import { describe, expect, it } from "vitest";
import {
  AUCTION_MIN_BID,
  AUCTION_MIN_RAISE,
  actionRejection,
  actionTiles,
  applyAction,
  availableActions,
  isGameAction,
  minimumBid,
  pendingAuction,
  type GameAction,
  type GameState,
} from "../index.js";
import { atStage, deepFreeze, giveSet, newGame, play, playAs, withRolls } from "../testUtils.js";

const CLAYTON_ROW = 3; // property, $70 — roll [1, 2] from Start
const NORTH_STATION = 5; // station, $200 — roll [2, 3]
const SEABREEZE = 6; // property, $100 — roll [3, 3] (doubles)

/** p1 landed on Clayton Row and declined it: the auction is open, with no bids. */
function auctionOnClaytonRow(settings?: Parameters<typeof newGame>[1]): GameState {
  return play(withRolls(newGame(3, settings), [1, 2]), "roll", "decline").state;
}

const bid = (amount: number): GameAction => ({ type: "bid", amount });

describe("starting an auction", () => {
  it("happens when a player declines, with auctions on", () => {
    const game = withRolls(newGame(3), [1, 2]);
    const { state, events } = play(game, "roll", "decline");

    expect(state.turn.stage).toEqual({ type: "auction", tileIndex: CLAYTON_ROW, highBid: 0, highBidderId: null });
    expect(events).toEqual([
      expect.objectContaining({ type: "diceRolled" }),
      expect.objectContaining({ type: "moved" }),
      { type: "declined", playerId: "p1", tileIndex: CLAYTON_ROW },
      { type: "auctionStarted", tileIndex: CLAYTON_ROW },
    ]);
    expect(state.properties[CLAYTON_ROW]!.owner).toBeNull();
    expect(state.players.map((p) => p.cash)).toEqual([1500, 1500, 1500]);
  });

  it("doesn't happen with auctions off", () => {
    const { state, events } = play(withRolls(newGame(3, { auctions: false }), [1, 2]), "roll", "decline");

    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events.map((e) => e.type)).not.toContain("auctionStarted");
  });

  it("works for stations too", () => {
    const { state } = play(withRolls(newGame(3), [2, 3]), "roll", "decline");

    expect(pendingAuction(state)?.tile.name).toBe("North Station");
    expect(state.turn.stage).toMatchObject({ type: "auction", tileIndex: NORTH_STATION });
  });

  it("is not offered when the player buys", () => {
    const { state } = play(withRolls(newGame(3), [1, 2]), "roll", "buy");

    expect(state.turn.stage.type).toBe("awaitingEndTurn");
  });
});

describe("who can do what during an auction", () => {
  it("lets every player bid or close it, and nothing else", () => {
    const state = auctionOnClaytonRow();

    for (const id of ["p1", "p2", "p3"]) expect(availableActions(state, id)).toEqual(["bid", "closeAuction"]);
  });

  it("includes the player who declined", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p1", bid(20));

    expect(state.turn.stage).toMatchObject({ highBid: 20, highBidderId: "p1" });
  });

  it("includes a player in jail", () => {
    const game = auctionOnClaytonRow();
    Object.assign(game.players[2]!, { inJail: true, position: 10 });
    const { state } = playAs(game, "p3", bid(30));

    expect(state.turn.stage).toMatchObject({ highBid: 30, highBidderId: "p3" });
  });

  it("excludes a bankrupt player", () => {
    const game = auctionOnClaytonRow();
    game.players[2]!.bankrupt = true;

    expect(applyAction(game, "p3", bid(20))).toMatchObject({ ok: false, code: "bankrupt" });
    expect(availableActions(game, "p3")).toEqual([]);
  });

  it("excludes strangers", () => {
    expect(applyAction(auctionOnClaytonRow(), "nobody", bid(20))).toMatchObject({ ok: false, code: "unknownPlayer" });
  });

  it("keeps the turn on hold: no rolling, buying or ending it", () => {
    const state = auctionOnClaytonRow();

    for (const type of ["roll", "buy", "decline", "endTurn", "payJailFine", "useJailCard"] as const) {
      expect(applyAction(state, "p1", { type })).toMatchObject({ ok: false, code: "wrongStage" });
    }
    // Other players can't take the current player's turn actions either.
    expect(applyAction(state, "p2", { type: "roll" })).toMatchObject({ ok: false, code: "notYourTurn" });
  });

  it("allows no building or mortgaging", () => {
    const game = auctionOnClaytonRow();
    giveSet(game, "p2", [1, 3].filter((i) => i !== CLAYTON_ROW));
    game.properties[1] = { owner: "p2", buildings: 0, mortgaged: false };

    for (const type of ["build", "sellBuilding", "mortgage", "unmortgage"] as const) {
      expect(actionTiles(game, "p2", type)).toEqual([]);
      expect(applyAction(game, "p2", { type, tileIndex: 1 })).toMatchObject({ ok: false });
    }
  });

  it("allows no bids or closing when there is no auction", () => {
    const game = withRolls(newGame(3), [1, 2]);

    expect(applyAction(game, "p1", bid(20))).toMatchObject({ ok: false, code: "wrongStage" });
    expect(applyAction(game, "p1", { type: "closeAuction" })).toMatchObject({ ok: false, code: "wrongStage" });
  });
});

describe("bidding", () => {
  it("starts at the minimum bid", () => {
    const state = auctionOnClaytonRow();

    expect(minimumBid(state)).toBe(AUCTION_MIN_BID);
    expect(actionRejection(state, "p2", bid(AUCTION_MIN_BID - 1))).toEqual({
      code: "notAllowed",
      reason: `The first bid must be at least $${AUCTION_MIN_BID}`,
    });
    const { state: after, events } = playAs(state, "p2", bid(AUCTION_MIN_BID));
    expect(after.turn.stage).toEqual({
      type: "auction",
      tileIndex: CLAYTON_ROW,
      highBid: AUCTION_MIN_BID,
      highBidderId: "p2",
    });
    expect(events).toEqual([{ type: "bidPlaced", playerId: "p2", tileIndex: CLAYTON_ROW, amount: AUCTION_MIN_BID }]);
  });

  it("needs each bid to beat the highest by the minimum raise", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p2", bid(100));
    const least = 100 + AUCTION_MIN_RAISE;

    expect(minimumBid(state)).toBe(least);
    for (const amount of [1, 100, least - 1]) {
      expect(actionRejection(state, "p3", bid(amount))).toEqual({
        code: "notAllowed",
        reason: `Bid at least $${least}: $${AUCTION_MIN_RAISE} more than the highest bid`,
      });
    }
    expect(playAs(state, "p3", bid(least)).state.turn.stage).toMatchObject({ highBid: least, highBidderId: "p3" });
  });

  it("allows any amount above the minimum, not just round ones", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p2", bid(137));

    expect(state.turn.stage).toMatchObject({ highBid: 137 });
  });

  it("refuses a bid above the player's cash, and allows all of it", () => {
    const game = auctionOnClaytonRow();
    game.players[1]!.cash = 80;

    expect(actionRejection(game, "p2", bid(81))).toEqual({
      code: "notAllowed",
      reason: "You have $80 and can't bid $81",
    });
    const { state } = playAs(game, "p2", bid(80));
    expect(state.turn.stage).toMatchObject({ highBid: 80, highBidderId: "p2" });
  });

  it("leaves out the bid button for a player who can't afford the minimum", () => {
    const game = auctionOnClaytonRow();
    game.players[1]!.cash = AUCTION_MIN_BID - 1;
    game.players[2]!.cash = 0;

    expect(availableActions(game, "p2")).toEqual(["closeAuction"]);
    expect(availableActions(game, "p3")).toEqual(["closeAuction"]);
    expect(availableActions(game, "p1")).toEqual(["bid", "closeAuction"]);
  });

  it("works out who can still bid from the current highest bid", () => {
    const game = auctionOnClaytonRow();
    game.players[1]!.cash = 99;
    const { state } = playAs(game, "p3", bid(98));

    // p2 has $99 but must bid at least 98 + AUCTION_MIN_RAISE now.
    expect(availableActions(state, "p2")).toEqual(["closeAuction"]);
    expect(availableActions(state, "p1")).toEqual(["bid", "closeAuction"]);
  });

  it("doesn't let the highest bidder bid against themselves", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p2", bid(50));

    expect(actionRejection(state, "p2", bid(60))).toEqual({
      code: "notAllowed",
      reason: "You already have the highest bid",
    });
    expect(availableActions(state, "p2")).toEqual(["closeAuction"]);
  });

  it("takes no money until the auction is closed", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p2", bid(500));

    expect(state.players.map((p) => p.cash)).toEqual([1500, 1500, 1500]);
  });

  it("refuses bids that aren't whole numbers", () => {
    const state = auctionOnClaytonRow();

    for (const amount of [12.5, NaN, Infinity, "20"]) {
      expect(applyAction(state, "p2", { type: "bid", amount } as GameAction)).toMatchObject({
        ok: false,
        code: "invalidAction",
      });
    }
    expect(applyAction(state, "p2", { type: "bid" } as GameAction)).toMatchObject({ ok: false, code: "invalidAction" });
    expect(applyAction(state, "p2", bid(0))).toMatchObject({ ok: false, code: "notAllowed" });
    expect(applyAction(state, "p2", bid(-50))).toMatchObject({ ok: false, code: "notAllowed" });
  });

  it("can be checked as network input", () => {
    expect(isGameAction({ type: "bid", amount: 20 })).toBe(true);
    expect(isGameAction({ type: "closeAuction" })).toBe(true);
    expect(isGameAction({ type: "bid", amount: 2.5 })).toBe(false);
    expect(isGameAction({ type: "bid" })).toBe(false);
  });
});

describe("closing the auction", () => {
  it("gives the tile to the highest bidder for their bid", () => {
    let state = auctionOnClaytonRow();
    state = playAs(state, "p2", bid(40)).state;
    state = playAs(state, "p3", bid(75)).state;
    state = playAs(state, "p2", bid(120)).state;
    const { state: after, events } = playAs(state, "p3", { type: "closeAuction" });

    expect(events).toEqual([
      { type: "auctionWon", playerId: "p2", tileIndex: CLAYTON_ROW, price: 120 },
      { type: "payment", from: "p2", to: "bank", amount: 120, reason: "auction", tileIndex: CLAYTON_ROW },
    ]);
    expect(after.properties[CLAYTON_ROW]).toEqual({ owner: "p2", buildings: 0, mortgaged: false });
    expect(after.players.map((p) => p.cash)).toEqual([1500, 1380, 1500]);
  });

  it("can be won by the player who declined, or by the one with all their cash", () => {
    const game = auctionOnClaytonRow();
    game.players[0]!.cash = 90;
    let state = playAs(game, "p1", bid(90)).state;
    state = playAs(state, "p1", { type: "closeAuction" }).state;

    expect(state.properties[CLAYTON_ROW]!.owner).toBe("p1");
    expect(state.players[0]!.cash).toBe(0);
  });

  it("ends the turn's waiting where the decline left it", () => {
    const state = playAs(auctionOnClaytonRow(), "p2", bid(20)).state;

    expect(playAs(state, "p1", { type: "closeAuction" }).state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(applyAction(playAs(state, "p1", { type: "closeAuction" }).state, "p1", { type: "endTurn" })).toMatchObject({
      ok: true,
    });
  });

  it("lets the player roll again after doubles", () => {
    const game = play(withRolls(newGame(3), [3, 3]), "roll", "decline").state; // Seabreeze, doubles
    expect(game.turn.stage).toMatchObject({ type: "auction", tileIndex: SEABREEZE });

    const bidding = playAs(game, "p2", bid(150)).state;
    expect(playAs(bidding, "p2", { type: "closeAuction" }).state.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(playAs(game, "p2", { type: "closeAuction" }).state.turn.stage).toEqual({ type: "awaitingRoll" });
  });

  it("with no bids leaves the tile with the bank and takes no money", () => {
    const { state, events } = playAs(auctionOnClaytonRow(), "p3", { type: "closeAuction" });

    expect(events).toEqual([{ type: "auctionUnsold", tileIndex: CLAYTON_ROW }]);
    expect(state.properties[CLAYTON_ROW]!.owner).toBeNull();
    expect(state.players.map((p) => p.cash)).toEqual([1500, 1500, 1500]);
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("lets the next player landing on an unsold tile buy it", () => {
    let state = playAs(auctionOnClaytonRow(), "p1", { type: "closeAuction" }).state;
    state = play(state, "endTurn").state;
    state = play(withRolls(state, [1, 2]), "roll").state;

    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: CLAYTON_ROW });
  });

  it("makes the winner the owner who collects rent", () => {
    let state = playAs(auctionOnClaytonRow(), "p2", bid(60)).state;
    state = playAs(state, "p1", { type: "closeAuction" }).state;
    state = { ...atStage(state, { type: "awaitingRoll" }), currentPlayerIndex: 2 }; // p3's turn
    state = play(withRolls(state, [1, 2]), "roll").state; // p3 lands on Clayton Row

    expect(state.players[2]!.cash).toBe(1500 - 4); // Clayton Row charges $4
    expect(state.players[1]!.cash).toBe(1500 - 60 + 4);
  });

  it("can be closed by any player, with or without bids", () => {
    for (const id of ["p1", "p2", "p3"]) {
      expect(playAs(auctionOnClaytonRow(), id, { type: "closeAuction" }).state.turn.stage.type).toBe("awaitingEndTurn");
    }
  });

  it("can't be closed twice or bid in afterwards", () => {
    const { state } = playAs(auctionOnClaytonRow(), "p2", { type: "closeAuction" });

    expect(applyAction(state, "p2", { type: "closeAuction" })).toMatchObject({ ok: false, code: "wrongStage" });
    expect(applyAction(state, "p2", bid(30))).toMatchObject({ ok: false, code: "wrongStage" });
  });

  it("counts a won tile's price as no income and its owner as a normal owner", () => {
    const state = playAs(playAs(auctionOnClaytonRow(), "p2", bid(60)).state, "p2", { type: "closeAuction" }).state;

    // Only the starting money of the first round: the tile isn't income.
    expect(state.players.map((p) => p.incomeThisRound)).toEqual([1500, 1500, 1500]);
  });
});

describe("the engine keeps the old state safe", () => {
  it("doesn't change the state it is given", () => {
    const state = deepFreeze(auctionOnClaytonRow());

    expect(() => applyAction(state, "p2", bid(50))).not.toThrow();
    expect(() => applyAction(state, "p2", { type: "closeAuction" })).not.toThrow();
    expect(state.turn.stage).toMatchObject({ highBid: 0, highBidderId: null });
  });

  it("is repeatable from a seed", () => {
    const run = () => playAs(playAs(auctionOnClaytonRow(), "p3", bid(77)).state, "p1", { type: "closeAuction" });

    expect(run()).toEqual(run());
  });
});
