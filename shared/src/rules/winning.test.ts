import { describe, expect, it } from "vitest";
import type { GameAction } from "../actions.js";
import { applyAction, availableActions } from "../applyAction.js";
import { tileNamed } from "../board.js";
import { createGame } from "../createGame.js";
import { atStage, deepFreeze, giveSet, newGame, play, withRolls } from "../testUtils.js";
import { SERVER_ID, type GameState } from "../types.js";
import { finalPlaces, totalValue, winChances } from "./winning.js";

const MUDBROOK = tileNamed("Mudbrook");
const CLAYTON_ROW = tileNamed("Clayton Row");
const STATION = tileNamed("North Station");
const POWER = tileNamed("Power Company");
const declare: GameAction = { type: "declareBankruptcy" };
const endTurn = (state: GameState) => play(atStage(state, { type: "awaitingEndTurn" }), "endTurn").state;

const own = (state: GameState, owner: string, ...tiles: number[]) => {
  for (const index of tiles) state.properties[index]!.owner = owner;
  return state;
};
const owes = (state: GameState, from: string, to: string, amount: number) => {
  state.players.find((p) => p.id === from)!.cash = 0;
  state.debts.push({ from, to, amount, reason: "card" });
  return state;
};

describe("the last player left", () => {
  it("wins: the game is over and the turn doesn't pass", () => {
    const { state, events } = play(deepFreeze(newGame(2)), declare);

    expect(state).toMatchObject({ status: "finished", winnerId: "p2", currentPlayerIndex: 1, outOrder: ["p1"] });
    expect(state.turn).toMatchObject({ number: 1, stage: { type: "awaitingEndTurn" } });
    expect(events.map((e) => e.type)).toEqual(["payment", "wentBankrupt", "gameOver"]);
    expect(events.at(-1)).toEqual({ type: "gameOver", winnerId: "p2" });
  });

  it("can win by being the one owed, and then takes the property", () => {
    const game = own(owes(newGame(2), "p1", "p2", 900), "p1", STATION);
    game.properties[STATION]!.mortgaged = true;

    const { state } = play(game, declare);

    expect(state.winnerId).toBe("p2");
    expect(state.properties[STATION]).toEqual({ owner: "p2", mortgaged: true, buildings: 0 });
  });

  it("wins even while owing the bank", () => {
    const { state } = play(owes(newGame(2), "p2", "bank", 50), declare);

    expect(state).toMatchObject({ status: "finished", winnerId: "p2" });
    expect(state.debts).toEqual([{ from: "p2", to: "bank", amount: 50, reason: "card" }]);
  });

  it("is left with nothing anyone may do", () => {
    const { state } = play(newGame(2), declare);

    for (const player of state.players) expect(availableActions(state, player.id)).toEqual([]);
    expect(applyAction(state, "p2", { type: "roll" })).toMatchObject({ ok: false, code: "gameOver" });
  });

  it("ends a game a buy choice was waiting in", () => {
    const choosing = play(withRolls(newGame(2), [1, 2]), "roll").state;

    const { state } = play(choosing, declare);

    expect(state.turn.stage.type).toBe("awaitingEndTurn");
    expect(state.properties[CLAYTON_ROW]!.owner).toBeNull();
  });

  it("cancels the offers that were waiting", () => {
    const offered = play(own(newGame(2), "p1", STATION), {
      type: "offerTrade",
      to: "p2",
      give: { cash: 0, tiles: [STATION], jailCards: 0 },
      get: { cash: 10, tiles: [], jailCards: 0 },
    }).state;

    const { state, events } = play(offered, declare);

    expect(state.offers).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: "tradeCancelled", offerId: 1 });
  });

  it("is only the last one: with two left the game goes on", () => {
    const { state, events } = play(newGame(3), declare);

    expect(state).toMatchObject({ status: "playing", winnerId: null });
    expect(finalPlaces(state)).toBeNull();
    expect(events.map((e) => e.type)).not.toContain("gameOver");
  });

  it("is 1st, and the others are ranked by when they went out", () => {
    let state = play(newGame(4), declare).state; // p1 out first
    state = endTurn(state); // p2
    state = play(state, declare).state; // p3 out
    state = play(state, declare).state; // p4 out: p2 wins

    expect(state.outOrder).toEqual(["p1", "p3", "p4"]);
    expect(finalPlaces(state)).toEqual(["p2", "p4", "p3", "p1"]);
  });
});

describe("total value", () => {
  it("is cash, tiles at their price and buildings at cost", () => {
    const game = giveSet(newGame(2), "p1", [MUDBROOK, CLAYTON_ROW]);
    game.properties[MUDBROOK]!.buildings = 2;
    game.properties[CLAYTON_ROW]!.buildings = 5; // a hotel counts as five

    // $1500 + $60 + $70 + 7 × $50
    expect(totalValue(game, "p1")).toBe(1980);
  });

  it("counts a mortgaged tile at half, and takes off what is owed", () => {
    const game = own(owes(newGame(2), "p1", "p2", 80), "p1", STATION);
    game.properties[STATION]!.mortgaged = true;

    expect(totalValue(game, "p1")).toBe(20); // $100 − $80
    expect(totalValue(game, "p2")).toBe(1500); // money owed to a player doesn't count
  });
});

describe("win chances", () => {
  const chancesWith = (setUp: (game: GameState) => void, players = 2) => {
    const game = newGame(players);
    setUp(game);
    return winChances(game);
  };
  /** p1's share when p1 has this strength and p2 has $1500. */
  const against1500 = (strength: number) => strength / (strength + 1500);

  it("start level and add up to 1", () => {
    expect(winChances(newGame(4))).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it("add the rent a player can expect to their value (the example in SPEC.md)", () => {
    const chances = chancesWith((game) => {
      own(game, "p1", STATION);
      game.players[0]!.cash = 500;
      game.players[1]!.cash = 1000;
    });

    // Ann: 500 + 200 + 25 × 1 opponent × 5 ÷ 7; Ben: 1000
    expect(chances[0]).toBeCloseTo(717.857 / 1717.857, 5);
    expect(chances[0]! + chances[1]!).toBeCloseTo(1, 10);
  });

  it("count rent from every opponent", () => {
    const [p1] = chancesWith((game) => own(game, "p1", STATION), 3);
    const strength = 1500 + 200 + (25 * 2 * 5) / 7;

    expect(p1).toBeCloseTo(strength / (strength + 3000), 10);
  });

  it("count no rent for a mortgaged tile", () => {
    const [p1] = chancesWith((game) => {
      own(game, "p1", STATION);
      game.properties[STATION]!.mortgaged = true;
    });

    expect(p1).toBeCloseTo(against1500(1600), 10);
  });

  it("use a dice total of 7 for utilities, whatever was rolled", () => {
    const [p1] = chancesWith((game) => {
      own(game, "p1", POWER);
      game.turn.lastRoll = [6, 6];
    });

    expect(p1).toBeCloseTo(against1500(1500 + 150 + (4 * 7 * 5) / 7), 10);
  });

  it("use the rent as it is now, even with the owner in jail", () => {
    const [p1] = chancesWith((game) => {
      giveSet(game, "p1", [MUDBROOK, CLAYTON_ROW]);
      game.players[0]!.inJail = true;
      game.settings.collectRentInJail = false;
    });

    // The whole set doubles the base rents of $2 and $4.
    expect(p1).toBeCloseTo(against1500(1500 + 130 + (12 * 5) / 7), 10);
  });

  it("never count a player below nothing, and are level when nobody has anything", () => {
    expect(chancesWith((game) => void owes(game, "p1", "bank", 500))).toEqual([0, 1]);
    expect(chancesWith((game) => game.players.forEach((p) => (p.cash = 0)))).toEqual([0.5, 0.5]);
  });

  it("are 0 for a bankrupt player and 1 for the winner", () => {
    expect(winChances(play(newGame(3), declare).state)).toEqual([0, 0.5, 0.5]);
    expect(winChances(play(owes(newGame(2), "p2", "bank", 5000), declare).state)).toEqual([0, 1]);
  });
});

describe("the history", () => {
  it("starts with the new game", () => {
    expect(newGame(2).history).toEqual([{ turn: 1, chances: [0.5, 0.5] }]);
  });

  it("gets a point at each turn's start, and none in between", () => {
    const moved = play(withRolls(newGame(3), [1, 2]), "roll", "buy").state;
    expect(moved.history).toHaveLength(1);

    const { state } = play(moved, "endTurn");

    expect(state.history).toHaveLength(2);
    expect(state.history[1]).toEqual({ turn: 2, chances: winChances(state) });
  });

  it("never changes the history of the state it was given", () => {
    const before = deepFreeze(newGame(3));

    const { state } = play(atStage(before, { type: "awaitingEndTurn" }), "endTurn");

    expect(before.history).toHaveLength(1);
    expect(state.history).toHaveLength(2);
  });

  it("gets a last point when the game ends", () => {
    let state = play(newGame(3), declare).state;
    state = play(state, declare).state;

    expect(state.history.map((point) => point.turn)).toEqual([1, 2, 2]);
    expect(state.history.at(-1)!.chances).toEqual([0, 0, 1]);
  });
});

describe("only bots left", () => {
  /** A game where the players named are computer players. */
  const withBots = (count: number, ...bots: string[]) => {
    const game = newGame(count);
    for (const player of game.players) if (bots.includes(player.id)) player.bot = true;
    return game;
  };
  const removed = (state: GameState, playerId: string) =>
    applyAction(state, SERVER_ID, { type: "removePlayer", playerId, reason: "left" });

  it("ends the game when the last person goes bankrupt: the richest bot wins", () => {
    const game = own(withBots(3, "p2", "p3"), "p3", STATION); // p3 is the richer bot
    const { state, events } = play(deepFreeze(game), declare);

    expect(state).toMatchObject({ status: "finished", winnerId: "p3", outOrder: ["p1"] });
    expect(state.players[state.currentPlayerIndex]!.id).toBe("p3");
    expect(events.map((e) => e.type).slice(-2)).toEqual(["onlyBotsLeft", "gameOver"]);
    expect(events.at(-1)).toEqual({ type: "gameOver", winnerId: "p3" });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    // Placed: the winner, then the other bot, then the person who went out.
    expect(finalPlaces(state)).toEqual(["p3", "p2", "p1"]);
  });

  it("ends the game when the last person is taken out of an online game", () => {
    const result = removed(deepFreeze(withBots(3, "p2", "p3")), "p1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe("finished");
    expect(result.events.map((e) => e.type)).toEqual(expect.arrayContaining(["playerRemoved", "onlyBotsLeft", "gameOver"]));
  });

  it("does not end the game when a bot leaves, or while a person is still in", () => {
    const game = withBots(4, "p3", "p4");
    // A bot goes bankrupt (p3's turn): two people and a bot remain.
    const afterBot = removed(game, "p3");
    expect(afterBot.ok && afterBot.state.status).toBe("playing");
    // A person leaves: one person and bots remain.
    const afterPerson = removed(game, "p1");
    expect(afterPerson.ok && afterPerson.state.status).toBe("playing");
    expect(afterPerson.ok && afterPerson.events.map((e) => e.type)).not.toContain("onlyBotsLeft");
    // Both bots go out: the two people play on.
    const afterBoth = afterBot.ok ? removed(afterBot.state, "p4") : afterBot;
    expect(afterBoth.ok && afterBoth.state.status).toBe("playing");
  });

  it("still ends by the last player left when that player is a bot, or a person", () => {
    const bots = play(withBots(2, "p2"), declare); // the person goes bankrupt: one bot left
    expect(bots.events.map((e) => e.type)).not.toContain("onlyBotsLeft");
    expect(bots.state).toMatchObject({ status: "finished", winnerId: "p2" });
    const bot = play(atStage(withBots(2, "p2"), { type: "awaitingEndTurn" }), "endTurn");
    const botGoes = play(bot.state, declare); // the bot goes bankrupt: the person wins
    expect(botGoes.events.map((e) => e.type)).not.toContain("onlyBotsLeft");
    expect(botGoes.state).toMatchObject({ status: "finished", winnerId: "p1" });
  });

  it("changes nothing in a game without bots", () => {
    const { events } = play(newGame(3), declare);
    expect(events.map((e) => e.type)).not.toContain("onlyBotsLeft");
  });
});

describe("the bot flag", () => {
  it("is set on the players made as bots, and on no one else", () => {
    const game = createGame({
      players: [
        { id: "a", name: "Ann", color: "#111111" },
        { id: "b", name: "Ben", color: "#222222", bot: true },
      ],
      seed: "flag",
    });
    expect(game.players[0]).not.toHaveProperty("bot");
    expect(game.players[1]!.bot).toBe(true);
  });
});
