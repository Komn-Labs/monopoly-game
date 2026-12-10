/**
 * Online, the server takes a player out of the game (SPEC.md Part 2, C2):
 * they left, lost the connection, or didn't play in time.
 */
import { describe, expect, it } from "vitest";
import type { GameAction } from "../actions.js";
import { actionRejection, applyAction, availableActions } from "../applyAction.js";
import { tileNamed } from "../board.js";
import { JAIL_CARD_ID } from "../cards.js";
import { createGame } from "../createGame.js";
import { atStage, deepFreeze, giveSet, newGame } from "../testUtils.js";
import { SERVER_ID, type GameState, type RemovalReason } from "../types.js";

const MUDBROOK = tileNamed("Mudbrook");
const CLAYTON_ROW = tileNamed("Clayton Row");
const STATION = tileNamed("North Station");

const remove = (playerId: string, reason: RemovalReason = "idle"): GameAction => ({ type: "removePlayer", playerId, reason });

/** The server's move: the new state and events, failing the test if it is refused. */
function byServer(state: GameState, action: GameAction) {
  const result = applyAction(state, SERVER_ID, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe("removing a player", () => {
  it("is for the server only: no player can remove anyone, themselves included", () => {
    const state = newGame(3);
    for (const playerId of ["p1", "p2"]) {
      expect(actionRejection(state, playerId, remove("p2"))).toEqual({ code: "notAllowed", reason: "Only the server can remove a player" });
      expect(availableActions(state, playerId)).not.toContain("removePlayer");
    }
    expect(actionRejection(state, SERVER_ID, remove("p2"))).toBeNull();
  });

  it("gives their cash and property back to the bank, buildings and mortgages cleared", () => {
    const state = giveSet(newGame(3), "p2", [MUDBROOK, CLAYTON_ROW]);
    state.properties[MUDBROOK]!.buildings = 2;
    state.properties[CLAYTON_ROW]!.buildings = 2;
    state.properties[STATION]!.owner = "p2";
    state.properties[STATION]!.mortgaged = true;
    state.players[1]!.jailCards = ["chance"];
    state.decks.chance = state.decks.chance.filter((id) => id !== JAIL_CARD_ID.chance);

    const { state: after, events } = byServer(deepFreeze(state), remove("p2", "disconnected"));

    expect(after.players[1]).toMatchObject({ bankrupt: true, removed: "disconnected", cash: 0, jailCards: [] });
    for (const tile of [MUDBROOK, CLAYTON_ROW, STATION]) {
      expect(after.properties[tile]).toEqual({ owner: null, buildings: 0, mortgaged: false });
    }
    expect(events).toEqual([
      { type: "payment", from: "p2", to: "bank", amount: 1500, reason: "bankruptcy" },
      { type: "playerRemoved", playerId: "p2", reason: "disconnected", tiles: [MUDBROOK, CLAYTON_ROW, STATION] },
    ]);
    expect(after.outOrder).toEqual(["p2"]);
  });

  it("on someone else's turn, leaves the turn where it was; the player is skipped from then on", () => {
    const state = atStage(newGame(3), { type: "awaitingEndTurn" });
    const { state: after } = byServer(state, remove("p2"));
    expect(after.currentPlayerIndex).toBe(0);
    expect(after.turn).toEqual(state.turn);

    const next = applyAction(after, "p1", { type: "endTurn" });
    expect(next.ok && next.state.players[next.state.currentPlayerIndex]!.id).toBe("p3");
  });

  it("on their own turn, at any stage, passes the turn to the next player", () => {
    for (const stage of [
      { type: "awaitingRoll" },
      { type: "awaitingBuyDecision", tileIndex: MUDBROOK },
      { type: "awaitingTaxChoice", tileIndex: tileNamed("Income Tax") },
      { type: "awaitingEndTurn" },
    ] as const) {
      const { state, events } = byServer(atStage(newGame(3), stage), remove("p1"));
      expect(state.players[state.currentPlayerIndex]!.id).toBe("p2");
      expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
      expect(events.at(-1)).toEqual({ type: "turnStarted", playerId: "p2", turnNumber: 2 });
    }
  });

  it("strikes off debts from and to them", () => {
    const state = newGame(3);
    state.debts.push({ from: "p1", to: "p2", amount: 50, reason: "rent" }, { from: "p2", to: "bank", amount: 20, reason: "tax" });
    state.players[0]!.cash = 0;
    state.players[1]!.cash = 0;
    expect(byServer(state, remove("p2")).state.debts).toEqual([]);
  });

  it("cancels the trade offers they made or were sent", () => {
    const state = newGame(3);
    state.offers.push({ id: 1, from: "p1", to: "p2", give: { cash: 10, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } });
    state.nextOfferId = 2;
    const { state: after, events } = byServer(state, remove("p2"));
    expect(after.offers).toEqual([]);
    expect(events.map((e) => e.type)).toContain("tradeCancelled");
  });

  it("with one player left, ends the game: the last player wins", () => {
    const state = newGame(2);
    const { state: after, events } = byServer(state, remove("p1", "left"));
    expect(after).toMatchObject({ status: "finished", winnerId: "p2" });
    expect(events.at(-1)).toEqual({ type: "gameOver", winnerId: "p2" });
    expect(actionRejection(after, SERVER_ID, remove("p2"))).toMatchObject({ code: "gameOver" });
  });

  it("refuses a player who isn't in the game or is already out", () => {
    const state = byServer(newGame(3), remove("p2")).state;
    expect(actionRejection(state, SERVER_ID, remove("p2"))).toEqual({ code: "notAllowed", reason: "Player 2 is already out of the game" });
    expect(actionRejection(state, SERVER_ID, remove("p9"))).toEqual({ code: "notAllowed", reason: "That player is not in this game" });
  });
});

describe("removing a player during an auction", () => {
  /** p1 declined Mudbrook; p2 bid 30 and p3 bid 40 is the highest. */
  const auction = (highBidderId: string) => atStage(newGame(3), { type: "auction", tileIndex: MUDBROOK, highBid: 40, highBidderId });

  it("withdraws their bid if it was the highest: the auction goes on with no bid", () => {
    const { state } = byServer(auction("p3"), remove("p3"));
    expect(state.turn.stage).toEqual({ type: "auction", tileIndex: MUDBROOK, highBid: 0, highBidderId: null });
  });

  it("of another player keeps the highest bid", () => {
    const { state } = byServer(auction("p3"), remove("p2"));
    expect(state.turn.stage).toEqual({ type: "auction", tileIndex: MUDBROOK, highBid: 40, highBidderId: "p3" });
  });

  it("of the player whose turn it is ends the auction (the highest bidder buys) and passes the turn", () => {
    const { state, events } = byServer(auction("p3"), remove("p1"));
    expect(state.properties[MUDBROOK]!.owner).toBe("p3");
    expect(state.players[2]!.cash).toBe(1460);
    expect(events.map((e) => e.type)).toEqual(["auctionWon", "payment", "payment", "playerRemoved", "turnStarted"]);
    expect(state.players[state.currentPlayerIndex]!.id).toBe("p2");
  });
});

describe("the server's moves", () => {
  it("may close an auction, and nothing a player does", () => {
    const state = atStage(newGame(3), { type: "auction", tileIndex: MUDBROOK, highBid: 40, highBidderId: "p2" });
    const { state: after } = byServer(state, { type: "closeAuction" });
    expect(after.properties[MUDBROOK]!.owner).toBe("p2");
    expect(actionRejection(newGame(3), SERVER_ID, { type: "roll" })).toEqual({ code: "notAllowed", reason: "The server doesn't roll the dice" });
    expect(actionRejection(newGame(3), SERVER_ID, { type: "closeAuction" })).toMatchObject({ code: "wrongStage" });
  });

  it("can't come from a player: no player may have the server's id", () => {
    const players = [
      { id: SERVER_ID, name: "Sly", color: "#f00" },
      { id: "p2", name: "Bob", color: "#00f" },
    ];
    expect(() => createGame({ players })).toThrow(/can't be used as a player id/);
  });
});
