/**
 * Games on one screen, made by the engine, that stand at the moment each window opens (13.2): a tile to buy,
 * an auction, Income Tax, a card to draw, jail, owing money, an offer to answer, properties to manage.
 * Each is a saved game (the page's own `boardGame.localGame`), so the browser check can open the window
 * at once and press its buttons, without playing to it by chance.
 */
import { PLAYER_COLORS, type GameState } from "../shared/src/index.js";
import { fullGamePlans, playGame } from "../shared/src/testing/gameCheck.js";
import { atStage, giveSet, newGame, play, playAs, withRolls } from "../shared/src/testUtils.js";

/** The page's saved-game format. A different one is dropped by the page, and the check then says the window never opened. */
export const SAVED_GAME_VERSION = 9;
export const SAVED_GAME_KEY = "boardGame.localGame";

const wrap = (state: GameState): string => JSON.stringify({ version: SAVED_GAME_VERSION, seed: "scenario", state, bots: {} });

function three(): GameState {
  const state = newGame(3, { startingCash: 1500 } as never, "scenario");
  state.players.forEach((player, i) => (player.name = ["Ann", "Ben", "Cleo"][i]!));
  return state;
}

export const SCENARIOS = {
  /** Ann, who has a street, on Royal Heights, to buy or auction. */
  buy: () => {
    const state = three();
    giveSet(state, "p1", [16, 18, 19]);
    state.players[0]!.position = 39;
    return wrap(atStage(state, { type: "awaitingBuyDecision", tileIndex: 39 }));
  },
  /** Ann, who has a street, has nothing left to do in her turn: it passes by itself unless she looks around. */
  over: () => {
    const state = three();
    giveSet(state, "p1", [16, 18, 19]);
    return wrap(atStage(state, { type: "awaitingEndTurn" }));
  },
  /** The same tile, declined: up for auction. */
  auction: () => {
    const state = three();
    state.players[0]!.position = 39;
    return wrap(play(atStage(state, { type: "awaitingBuyDecision", tileIndex: 39 }), "decline").state);
  },
  /** Income Tax, with money received. */
  tax: () => {
    const state = three();
    state.players[0]!.position = 4;
    state.players[0]!.incomeThisRound = 900;
    return wrap(atStage(state, { type: "awaitingTaxChoice", tileIndex: 4 }));
  },
  /** Ann rolls double 1 from Start onto a Treasure card. */
  card: () => wrap(withRolls(three(), [1, 1])),
  /** Ann in jail holding a jail card. */
  jail: () => {
    const state = three();
    const ann = state.players[0]!;
    ann.position = 10;
    ann.inJail = true;
    ann.jailCards = ["chest"] as never;
    return wrap(state);
  },
  /** Ann's own properties, with houses and a mortgage, to build on, sell and mortgage. */
  manage: () => {
    const state = three();
    giveSet(state, "p1", [16, 18, 19]);
    giveSet(state, "p1", [1, 3]);
    giveSet(state, "p1", [5, 15]);
    giveSet(state, "p2", [37, 39]);
    for (const tile of [16, 18, 19]) state.properties[tile]!.buildings = 1;
    state.properties[3]!.mortgaged = true;
    return wrap(state);
  },
  /** Ann owes Ben $500 for two houses on Royal Heights, with houses and stations she can sell and mortgage. */
  debt: () => {
    const state = three();
    giveSet(state, "p2", [37, 39]);
    state.properties[39]!.buildings = 2;
    giveSet(state, "p1", [16, 18, 19]);
    giveSet(state, "p1", [5, 15]);
    for (const tile of [16, 18, 19]) state.properties[tile]!.buildings = 2;
    state.players[0]!.position = 36;
    state.players[0]!.cash = 100;
    return wrap(play(withRolls(state, [1, 2]), "roll").state);
  },
  /** Ann owes the bank $90 and has nothing to sell: only bankruptcy is left. */
  broke: () => {
    const state = three();
    state.players[0]!.position = 36;
    state.players[0]!.cash = 10;
    return wrap(play(withRolls(state, [1, 1]), "roll").state);
  },
  /** Ben's turn, with an offer from Ann to answer: her Amber Hill and $200 for his Sapphire Bay. */
  offer: () => {
    const state = three();
    giveSet(state, "p1", [16, 18, 19]);
    giveSet(state, "p2", [37, 39]);
    const made = playAs(state, "p1", {
      type: "offerTrade",
      to: "p2",
      give: { cash: 200, tiles: [16], jailCards: 0 },
      get: { cash: 0, tiles: [37], jailCards: 0 },
    }).state;
    return wrap({ ...made, currentPlayerIndex: 1 });
  },
  /** Two players, and Ann owes the bank with nothing to sell: when she gives up, Ben has won. */
  last: () => {
    const state = newGame(2, { startingCash: 1500 } as never, "scenario");
    state.players.forEach((player, i) => (player.name = ["Ann", "Ben"][i]!));
    state.players[0]!.position = 36;
    state.players[0]!.cash = 10;
    return wrap(play(withRolls(state, [1, 1]), "roll").state);
  },
  /** A whole game, played to its winner by the game checker's players: a long graph, many properties, two names as long as can be (one with nowhere to break). */
  finished: () => {
    const { state } = playGame(fullGamePlans("phone", 4)[1]!);
    state.players.forEach((player, i) => {
      player.name = ["Ann", "WWWWWWWWWWWWWWWWWW", "Maximilian Long Nm", "Dev", "Eve", "Fay"][i]!;
      player.color = PLAYER_COLORS[i]!.value;
    });
    return wrap(state);
  },
  /** The same game, won by a computer player with a name of two words. */
  botWon: () => {
    const { state } = playGame(fullGamePlans("phone", 4)[1]!);
    const winner = state.players.find((player) => !player.bankrupt)!;
    state.players.forEach((player, i) => (player.name = ["Ann", "Ben", "Cleo", "Dev", "Eve", "Fay"][i]!));
    Object.assign(winner, { name: "Maximilian Long Nm", bot: true });
    return wrap(state);
  },
  /** Six players: more than fit across a phone. */
  crowd: () => {
    const state = newGame(6, { startingCash: 1500 } as never, "scenario");
    state.players.forEach((player, i) => (player.name = ["Ann", "Ben", "Cleo", "Dev", "Eve", "Fay"][i]!));
    return wrap(state);
  },
  /** Ann's turn, with properties on both sides for a trade. */
  trade: () => {
    const state = three();
    giveSet(state, "p1", [16, 18, 19]);
    giveSet(state, "p1", [5]);
    giveSet(state, "p2", [37, 39]);
    giveSet(state, "p2", [11, 13]);
    return wrap(state);
  },
} satisfies Record<string, () => string>;

export type ScenarioName = keyof typeof SCENARIOS;
