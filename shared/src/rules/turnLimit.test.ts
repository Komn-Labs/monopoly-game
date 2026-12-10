import { describe, expect, it } from "vitest";
import type { GameAction } from "../actions.js";
import { applyAction, availableActions } from "../applyAction.js";
import { BOARD, isOwnable, tileNamed } from "../board.js";
import { TURN_LIMIT_PER_PLAYER } from "../config.js";
import { atStage, deepFreeze, newGame, play } from "../testUtils.js";
import type { GameState } from "../types.js";
import { finalPlaces, rankByWealth, turnLimit } from "./winning.js";

const MUDBROOK = tileNamed("Mudbrook");
const STATION = tileNamed("North Station");
const declare: GameAction = { type: "declareBankruptcy" };

/** A game of `count` players on the last turn it is allowed, waiting for that turn to end. */
function onLastTurn(count: number): GameState {
  const game = atStage(newGame(count), { type: "awaitingEndTurn" });
  game.turn.number = turnLimit(game);
  return game;
}

const own = (state: GameState, owner: string, ...tiles: number[]) => {
  for (const index of tiles) state.properties[index]!.owner = owner;
  return state;
};

describe("the turn limit", () => {
  it("is 200 turns for each player who started", () => {
    expect(TURN_LIMIT_PER_PLAYER).toBe(200);
    expect(turnLimit(newGame(2))).toBe(400);
    expect(turnLimit(newGame(6))).toBe(1200);
  });

  it("counts everyone who started, also those who have gone bankrupt", () => {
    const game = newGame(4);
    game.players[3]!.bankrupt = true;

    expect(turnLimit(game)).toBe(800);
  });

  it("lets the turn pass until the last one", () => {
    const game = atStage(newGame(3), { type: "awaitingEndTurn" });
    game.turn.number = turnLimit(game) - 1;

    const { state, events } = play(game, "endTurn");

    expect(state.status).toBe("playing");
    expect(state.turn.number).toBe(turnLimit(game));
    expect(events.map((e) => e.type)).toEqual(["turnStarted"]);
  });

  it("ends the game when the last turn ends, and the turn doesn't pass", () => {
    const { state, events } = play(deepFreeze(onLastTurn(3)), "endTurn");

    expect(state.status).toBe("finished");
    expect(state.turn).toMatchObject({ number: 600, stage: { type: "awaitingEndTurn" }, rollAgain: false });
    expect(events.map((e) => e.type)).toEqual(["turnLimitReached", "gameOver"]);
    expect(events[0]).toEqual({ type: "turnLimitReached", turns: 600 });
  });

  it("leaves everyone in the game and nothing for anyone to do", () => {
    const { state } = play(onLastTurn(3), "endTurn");

    expect(state.players.filter((p) => !p.bankrupt)).toHaveLength(3);
    for (const player of state.players) expect(availableActions(state, player.id)).toEqual([]);
    expect(applyAction(state, "p1", { type: "endTurn" })).toMatchObject({ ok: false, code: "gameOver" });
  });

  it("adds the last point to the win chances", () => {
    const game = onLastTurn(3);
    const before = game.history.length;

    const { state } = play(game, "endTurn");

    expect(state.history).toHaveLength(before + 1);
    expect(state.history.at(-1)!.turn).toBe(600);
  });
});

describe("who wins at the turn limit", () => {
  it("is the richest player, and becomes the current player", () => {
    const game = onLastTurn(3);
    game.players[2]!.cash += 500;

    const { state, events } = play(game, "endTurn");

    expect(state).toMatchObject({ winnerId: "p3", currentPlayerIndex: 2 });
    expect(events.at(-1)).toEqual({ type: "gameOver", winnerId: "p3" });
  });

  it("counts tiles at their price, buildings at cost and what is owed", () => {
    // p1 holds the tile and a house, p2 holds the cash that is worth less, and p3 owes.
    const game = own(onLastTurn(3), "p1", MUDBROOK);
    game.properties[MUDBROOK]!.buildings = 1;
    game.players[1]!.cash = 1500 + 100;
    game.players[2]!.cash = 0;
    game.debts.push({ from: "p3", to: "p2", amount: 50, reason: "card" });

    expect(rankByWealth(game).map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
  });

  it("counts a mortgaged tile at half its price", () => {
    const game = own(onLastTurn(2), "p1", STATION);
    game.players[0]!.cash = 1000;
    game.players[1]!.cash = 1000 + 150;

    // The station costs $200: $100 mortgaged, so p2's $150 is more; unmortgaged it is $200, so p1 leads.
    game.properties[STATION]!.mortgaged = true;
    expect(play(game, "endTurn").state.winnerId).toBe("p2");
    game.properties[STATION]!.mortgaged = false;
    expect(play(game, "endTurn").state.winnerId).toBe("p1");
  });

  it("goes to the player with more cash when they are worth the same", () => {
    const game = own(onLastTurn(2), "p1", STATION);
    game.players[0]!.cash = 1000;
    game.players[1]!.cash = 1200;

    // Both are worth $1,200 (p1: $1,000 + a $200 station), p2 has the cash.
    expect(play(game, "endTurn").state.winnerId).toBe("p2");
  });

  it("goes to the earlier seat when they are level in everything", () => {
    expect(play(onLastTurn(4), "endTurn").state.winnerId).toBe("p1");
  });

  it("ignores players who went bankrupt", () => {
    const game = onLastTurn(3);
    game.players[0]!.bankrupt = true;
    game.players[0]!.cash = 0;
    game.outOrder.push("p1");
    game.currentPlayerIndex = 1;

    const { state } = play(game, "endTurn");

    expect(state.winnerId).toBe("p2");
    expect(state.outOrder).toEqual(["p1"]);
  });

  it("is decided by value, not by who owns the most tiles", () => {
    const game = onLastTurn(2);
    // p1 has two cheap tiles; p2 has the dearest one, which is worth more than both.
    const dearest = BOARD.filter(isOwnable).sort((a, b) => b.price - a.price)[0]!;
    own(game, "p1", tileNamed("Mudbrook"), tileNamed("Clayton Row"));
    own(game, "p2", dearest.index);
    game.players[0]!.cash = 100;
    game.players[1]!.cash = 100;

    const [first] = rankByWealth(game);
    expect(first!.id).toBe("p2");
  });
});

describe("the end of the game at the turn limit", () => {
  it("is also reached when a player goes bankrupt on the last turn and two or more are left", () => {
    const game = atStage(onLastTurn(3), { type: "awaitingRoll" });

    const { state, events } = play(game, declare);

    expect(events.map((e) => e.type)).toEqual(["payment", "wentBankrupt", "turnLimitReached", "gameOver"]);
    expect(state).toMatchObject({ status: "finished", outOrder: ["p1"] });
    expect(state.winnerId).toBe("p2");
  });

  it("still ends because of the last player left, when that happens on the last turn", () => {
    const game = atStage(onLastTurn(2), { type: "awaitingRoll" });

    const { events } = play(game, declare);

    expect(events.map((e) => e.type)).toEqual(["payment", "wentBankrupt", "gameOver"]);
  });

  it("cancels the offers that wait", () => {
    const game = onLastTurn(3);
    const offer: GameAction = {
      type: "offerTrade",
      to: "p2",
      give: { cash: 10, tiles: [], jailCards: 0 },
      get: { cash: 0, tiles: [], jailCards: 0 },
    };
    const withOffer = play(game, offer).state;
    expect(withOffer.offers).toHaveLength(1);

    const { state, events } = play(withOffer, "endTurn");

    expect(state.offers).toEqual([]);
    expect(events.map((e) => e.type)).toEqual(["turnLimitReached", "gameOver", "tradeCancelled"]);
    expect(events.at(-1)).toMatchObject({ type: "tradeCancelled", reason: "The game is over" });
  });

  it("places those still in the game by wealth, then those who went out, the last out first", () => {
    const game = onLastTurn(4);
    game.players[3]!.bankrupt = true;
    game.outOrder.push("p4");
    game.players[0]!.cash = 900;
    game.players[1]!.cash = 2000;
    game.players[2]!.cash = 1200;
    game.currentPlayerIndex = 0;

    const { state } = play(game, "endTurn");

    expect(finalPlaces(state)).toEqual(["p2", "p3", "p1", "p4"]);
  });

  it("gives the same places as a last-player win when only one is left", () => {
    const { state } = play(newGame(3), declare, declare);

    expect(finalPlaces(state)).toEqual(["p3", "p2", "p1"]);
  });
});

describe("a game nobody can lose", () => {
  it("ends at the limit even when two players hold every tile with hotels and more money than the other can take", () => {
    const game = onLastTurn(2);
    for (const [i, tile] of Object.keys(game.properties).entries()) {
      game.properties[Number(tile)]!.owner = i % 2 === 0 ? "p1" : "p2";
    }
    game.players[0]!.cash = 250_000;
    game.players[1]!.cash = 240_000;

    const { state } = play(game, "endTurn");

    expect(state).toMatchObject({ status: "finished", winnerId: "p1" });
    expect(state.players.every((p) => !p.bankrupt)).toBe(true);
  });
});
