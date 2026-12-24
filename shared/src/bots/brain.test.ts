/** The bot brain: its choices in set positions, the promises it keeps, and that it always has a move. */
import { describe, expect, it } from "vitest";
import { actionTiles, applyAction, availableActions } from "../applyAction.js";
import type { GameAction } from "../actions.js";
import { BOARD, HOTEL, JAIL_INDEX, groupTiles, type PropertyTile } from "../board.js";
import { nextRandom, seedRng } from "../rng.js";
import { canRaiseMoney } from "../rules/debt.js";
import { randomStep, startGame } from "../testing/gameCheck.js";
import { atStage, deepFreeze, giveSet, newGame } from "../testUtils.js";
import type { GameState, PlayerId } from "../types.js";
import { chooseBotMove, explainBotMove } from "./brain.js";
import { BOT_STYLES, type BotPersonality, type BotStyle } from "./personality.js";

const MUDBROOK = 1; // brown, $60
const CLAYTON_ROW = 3; // brown, $70
const INCOME_TAX = 4;
const NORTH_STATION = 5;
const SEABREEZE = 6; // light blue, $100
const AMBER_HILL = 16; // orange, $180
const ORANGE = groupTiles("orange");
const BROWN = groupTiles("brown");

/** Never a mistake (mistakes come with a draw under 8 %), or always one. */
const sure = () => 0.99;
const slips = () => 0;
const bot = (style: BotStyle, skill = 1): BotPersonality => ({ style, skill });
const move = (state: GameState, style: BotStyle, random = sure, id: PlayerId = "p1") => chooseBotMove(state, id, bot(style), random);

/** A four-player game where p1's turn waits at `stage`, after `setup`. */
function position(stage: GameState["turn"]["stage"], setup: (game: GameState) => void = () => {}): GameState {
  const game = newGame(4);
  setup(game);
  return atStage(game, stage);
}
const p = (game: GameState, id: PlayerId) => game.players.find((player) => player.id === id)!;

describe("buying", () => {
  const offered = (cash: number, setup?: (game: GameState) => void) =>
    position({ type: "awaitingBuyDecision", tileIndex: SEABREEZE }, (game) => {
      Object.assign(p(game, "p1"), { cash, position: SEABREEZE });
      setup?.(game);
    });

  it("buys what its personality can spare: a careful bot keeps $350, the others less", () => {
    // $400 less $100 leaves $300.
    expect(move(offered(400), "careful")).toEqual({ type: "decline" });
    for (const style of ["steady", "bold", "trader"] as const) expect(move(offered(400), style)).toEqual({ type: "buy" });
    // Leaving $100: only bold ($50) still buys.
    expect(move(offered(200), "bold")).toEqual({ type: "buy" });
    for (const style of ["careful", "steady", "trader"] as const) expect(move(offered(200), style)).toEqual({ type: "decline" });
  });

  it("stretches for the tile that completes its set, even when careful", () => {
    const state = position({ type: "awaitingBuyDecision", tileIndex: CLAYTON_ROW }, (game) => {
      Object.assign(p(game, "p1"), { cash: 120, position: CLAYTON_ROW });
      game.properties[MUDBROOK] = { owner: "p1", buildings: 0, mortgaged: false };
    });
    expect(move(state, "careful")).toEqual({ type: "buy" });
  });

  it("declines what it can't afford", () => {
    expect(move(offered(60), "bold")).toEqual({ type: "decline" });
  });

  it("never buys so that it couldn't pay the rent it can see coming, not even by mistake", () => {
    // p2's hotels on the orange set: Amber Hill ($950) and Sunset Boulevard ($975) are 10 and 12 tiles ahead of Seabreeze.
    const dangerous = offered(1050, (game) => {
      giveSet(game, "p2", ORANGE);
      for (const index of ORANGE) game.properties[index]!.buildings = HOTEL;
    });
    expect(move(dangerous, "bold")).toEqual({ type: "buy" }); // $950 left and Seabreeze's $50 mortgage cover $975
    const tight = offered(1000, (game) => {
      giveSet(game, "p2", ORANGE);
      for (const index of ORANGE) game.properties[index]!.buildings = HOTEL;
    });
    expect(move(tight, "bold")).toEqual({ type: "decline" });
    expect(move(tight, "bold", slips)).toEqual({ type: "decline" });
  });
});

describe("Income Tax", () => {
  const onTax = (income: number) =>
    position({ type: "awaitingTaxChoice", tileIndex: INCOME_TAX }, (game) => Object.assign(p(game, "p1"), { cash: 1500, position: INCOME_TAX, incomeThisRound: income }));

  it("pays the cheaper choice, by any personality, even when it would make a mistake", () => {
    for (const style of BOT_STYLES) {
      for (const random of [sure, slips]) {
        expect(move(onTax(1500), style, random)).toEqual({ type: "payTaxPercent" }); // $150 < $200
        expect(move(onTax(3000), style, random)).toEqual({ type: "payTaxFlat" }); // $300 > $200
        expect(move(onTax(2000), style, random)).toEqual({ type: "payTaxFlat" }); // a tie: the flat amount
      }
    }
  });
});

describe("owing money", () => {
  /** p1 owes p2 `amount` with no cash, at the end of its turn. */
  const owing = (amount: number, setup: (game: GameState) => void) =>
    position({ type: "awaitingEndTurn" }, (game) => {
      p(game, "p1").cash = 0;
      game.debts.push({ from: "p1", to: "p2", amount, reason: "rent" });
      setup(game);
    });

  it("mortgages a lone tile before a station, and a station before a whole set", () => {
    const state = owing(300, (game) => {
      game.properties[SEABREEZE] = { owner: "p1", buildings: 0, mortgaged: false };
      game.properties[NORTH_STATION] = { owner: "p1", buildings: 0, mortgaged: false };
      giveSet(game, "p1", BROWN);
    });
    expect(move(state, "steady")).toEqual({ type: "mortgage", tileIndex: SEABREEZE });
    const next = applyAction(state, "p1", { type: "mortgage", tileIndex: SEABREEZE });
    expect(next.ok && move(next.state, "steady")).toEqual({ type: "mortgage", tileIndex: NORTH_STATION });
  });

  it("sells houses last, from where they earn least", () => {
    const state = owing(400, (game) => {
      giveSet(game, "p1", ORANGE);
      for (const index of ORANGE) game.properties[index]!.buildings = 2;
      game.properties[SEABREEZE] = { owner: "p1", buildings: 0, mortgaged: false };
    });
    expect(move(state, "steady")).toEqual({ type: "mortgage", tileIndex: SEABREEZE });
    const noLoneTile = owing(400, (game) => {
      giveSet(game, "p1", ORANGE);
      for (const index of ORANGE) game.properties[index]!.buildings = 2;
    });
    const sold = move(noLoneTile, "steady");
    expect(sold?.type).toBe("sellBuilding");
  });

  it("never declares bankruptcy while it can still sell or mortgage, whatever its mistakes", () => {
    const state = owing(5000, (game) => {
      game.properties[AMBER_HILL] = { owner: "p1", buildings: 0, mortgaged: false };
    });
    for (const style of BOT_STYLES) {
      for (const random of [sure, slips]) expect(move(state, style, random)).toEqual({ type: "mortgage", tileIndex: AMBER_HILL });
    }
  });

  it("declares bankruptcy only when nothing is left", () => {
    const state = owing(500, () => {});
    expect(canRaiseMoney(state, p(state, "p1"))).toBe(false);
    expect(move(state, "careful")).toEqual({ type: "declareBankruptcy" });
  });

  it("raises the money before anything else on its turn", () => {
    const state = owing(50, (game) => {
      game.properties[SEABREEZE] = { owner: "p1", buildings: 0, mortgaged: false };
    });
    const atRoll = atStage(state, { type: "awaitingRoll" });
    expect(move(atRoll, "bold")).toEqual({ type: "mortgage", tileIndex: SEABREEZE });
  });
});

describe("jail", () => {
  const jailed = (cash: number, setup: (game: GameState) => void = () => {}) =>
    position({ type: "awaitingRoll" }, (game) => {
      Object.assign(p(game, "p1"), { cash, position: JAIL_INDEX, inJail: true, jailTurns: 0 });
      setup(game);
    });

  it("gets out at once: a card first, else the fine", () => {
    expect(move(jailed(500, (game) => (p(game, "p1").jailCards = ["chance"])), "bold")).toEqual({ type: "useJailCard" });
    expect(move(jailed(500), "steady")).toEqual({ type: "payJailFine" });
  });

  it("rolls for doubles when it can't spare the fine", () => {
    expect(move(jailed(120), "bold")).toEqual({ type: "roll" });
  });

  it("when careful, pays early in the game and stays late, once the board is bought and built on", () => {
    expect(move(jailed(800), "careful")).toEqual({ type: "payJailFine" });
    const late = jailed(800, (game) => {
      for (const tile of BOARD) if (game.properties[tile.index]) game.properties[tile.index]!.owner = "p2";
      for (const index of ORANGE) game.properties[index]!.buildings = 3;
    });
    expect(move(late, "careful")).toEqual({ type: "roll" });
    expect(move(late, "steady")).toEqual({ type: "payJailFine" });
  });
});

describe("auctions", () => {
  const auction = (highBid: number, highBidderId: PlayerId | null, cash = 1500) =>
    position({ type: "auction", tileIndex: SEABREEZE, highBid, highBidderId }, (game) => {
      for (const player of game.players) player.cash = cash;
    });

  it("opens at about half the price, in round numbers", () => {
    const bid = move(auction(0, null), "steady", () => 0.5);
    expect(bid).toEqual({ type: "bid", amount: 50 });
  });

  it("bids up to its personality's share of the price, plus part of what the tile adds to a set, and then stops", () => {
    // Seabreeze costs $100 and is worth $120 to it (its first tile of a new set): careful goes to
    // 0.9 × $100 + half of $20 = $100, bold to 1.3 × $100 + $10 = $140.
    expect(move(auction(90, "p2"), "careful")).toEqual({ type: "bid", amount: 100 });
    expect(move(auction(99, "p2"), "careful")).toBeNull();
    expect(move(auction(130, "p2"), "bold")).toEqual({ type: "bid", amount: 140 });
    expect(move(auction(139, "p2"), "bold")).toBeNull();
  });

  it("a trader pays all of what a tile adds to a set, the others half", () => {
    // Coral Bay ($110) blocks p2, who holds the rest of the light blue set: worth 1.7 × $110 = $187 to p1.
    const blocking = (highBid: number) =>
      position({ type: "auction", tileIndex: 8, highBid, highBidderId: "p3" }, (game) => {
        game.properties[6] = { owner: "p2", buildings: 0, mortgaged: false };
        game.properties[9] = { owner: "p2", buildings: 0, mortgaged: false };
      });
    // Steady: $110 + half of $77 = $148; trader: 1.1 × $110 + $77 = $198.
    expect(move(blocking(150), "steady")).toBeNull();
    expect(move(blocking(150), "trader")?.type).toBe("bid");
    expect(move(blocking(197), "trader")).toBeNull();
  });

  it("doesn't bid against itself, nor more than it has", () => {
    expect(move(auction(60, "p1"), "bold")).toBeNull();
    const poor = move(auction(10, "p2", 40), "bold");
    expect(poor === null || (poor.type === "bid" && poor.amount <= 40)).toBe(true);
  });

  it("bids off its turn too: any player may", () => {
    expect(move(auction(20, "p1"), "steady", sure, "p3")?.type).toBe("bid");
  });
});

describe("building", () => {
  const withSet = (cash: number, buildings: number, stage: GameState["turn"]["stage"] = { type: "awaitingEndTurn" }) =>
    position(stage, (game) => {
      p(game, "p1").cash = cash;
      giveSet(game, "p1", ORANGE);
      for (const index of ORANGE) game.properties[index]!.buildings = buildings;
    });

  it("builds where a house adds the most rent for its cost, before rolling or ending its turn", () => {
    const action = move(withSet(2000, 0), "steady");
    expect(action?.type).toBe("build");
    expect(ORANGE).toContain((action as { tileIndex: number }).tileIndex);
    expect(move(withSet(2000, 0, { type: "awaitingRoll" }), "steady")?.type).toBe("build");
  });

  it("keeps its reserve: a steady bot won't go under $200", () => {
    expect(move(withSet(250, 0), "steady")).toEqual({ type: "endTurn" }); // $250 less $100 leaves $150
    expect(move(withSet(250, 0), "bold")?.type).toBe("build");
  });

  it("when careful, stops at three houses until it is well off; a bold bot goes on to hotels", () => {
    expect(move(withSet(700, 3), "careful")).toEqual({ type: "endTurn" });
    expect(move(withSet(2000, 3), "careful")?.type).toBe("build");
    expect(move(withSet(700, 3), "bold")?.type).toBe("build");
  });

  it("a small mistake skips a build, but never anything worse", () => {
    expect(move(withSet(2000, 0), "steady", slips)).toEqual({ type: "endTurn" });
  });
});

describe("trade offers", () => {
  it("answers an offer made to it, on or off its turn (a $900 offer for a $100 tile: accepted; trading itself is in trading.test.ts)", () => {
    const state = position({ type: "awaitingRoll" }, (game) => {
      game.properties[SEABREEZE] = { owner: "p3", buildings: 0, mortgaged: false };
      game.offers.push({ id: 7, from: "p2", to: "p3", give: { cash: 900, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [SEABREEZE], jailCards: 0 } });
    });
    expect(move(state, "trader", sure, "p3")).toEqual({ type: "acceptTrade", offerId: 7 });
    state.offers[0]!.give.cash = 10; // $10 for it: turned down
    expect(move(state, "trader", sure, "p3")).toEqual({ type: "declineTrade", offerId: 7 });
  });
});

describe("whose move it is", () => {
  it("waits when it isn't its turn, and when the game is over", () => {
    const state = position({ type: "awaitingRoll" });
    expect(move(state, "steady", sure, "p2")).toBeNull();
    expect(move({ ...state, status: "finished" }, "steady")).toBeNull();
    expect(move(state, "steady")).toEqual({ type: "roll" });
  });

  it("never changes the game it is given, and makes the same choice with the same random numbers", () => {
    const state = deepFreeze(position({ type: "awaitingEndTurn" }, (game) => giveSet(game, "p1", ORANGE)));
    const random = () => {
      const holder = { rng: seedRng("same") };
      return () => nextRandom(holder);
    };
    expect(() => move(state, "bold", random())).not.toThrow();
    expect(move(state, "bold", random())).toEqual(move(state, "bold", random()));
  });

  it("explains its choice, and says when it is a mistake", () => {
    const state = position({ type: "awaitingBuyDecision", tileIndex: SEABREEZE }, (game) => (p(game, "p1").position = SEABREEZE));
    expect(explainBotMove(state, "p1", bot("steady"), sure)).toMatchObject({ action: { type: "buy" }, reason: expect.stringContaining("Seabreeze") });
    expect(explainBotMove(state, "p1", bot("steady"), slips)).toMatchObject({ action: { type: "decline" }, mistake: expect.stringContaining("Seabreeze") });
  });
});

describe("in thousands of positions from random games", () => {
  /** Every position of a few of the game checker's random games, as far as `actions` each. */
  function positions(games: number, actions: number): GameState[] {
    const found: GameState[] = [];
    for (let g = 0; g < games; g++) {
      const plan = { name: `positions ${g}`, seed: `bot positions ${g}`, players: 2 + (g % 5), turns: 400, broke: g % 3 === 0, toWin: g % 2 === 0 };
      let state = startGame(plan);
      const holder = { rng: seedRng(`${plan.seed}/choices`) };
      for (let i = 0; i < actions && state.status === "playing"; i++) {
        found.push(state);
        const step = randomStep(state, () => nextRandom(holder), plan.toWin);
        if (!step) break;
        const result = applyAction(state, step.playerId, step.action);
        if (result.ok) state = result.state;
      }
    }
    return found;
  }

  it("on its turn it always has a move, and the engine allows it, in every style", () => {
    const random = (() => {
      const holder = { rng: seedRng("any") };
      return () => nextRandom(holder);
    })();
    let checked = 0;
    for (const state of positions(12, 400)) {
      if (state.turn.stage.type === "auction") continue;
      const id = state.players[state.currentPlayerIndex]!.id;
      for (const style of BOT_STYLES) {
        const action = chooseBotMove(state, id, { style, skill: 0.6 + 0.4 * random() }, random) as GameAction;
        expect(action, `${style} at ${state.turn.stage.type}`).not.toBeNull();
        const result = applyAction(state, id, action);
        expect(result.ok, `${style}: ${JSON.stringify(action)} ${result.ok ? "" : result.reason}`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5000);
  }, 30_000); // about 2 s here, but a slow CI machine has taken over the usual 5 s; check:bots limits how long a decision takes

  it("in an auction it bids only what the engine allows, or waits", () => {
    let bids = 0;
    for (const state of positions(12, 400)) {
      if (state.turn.stage.type !== "auction") continue;
      for (const player of state.players.filter((pl) => !pl.bankrupt)) {
        for (const style of BOT_STYLES) {
          const action = chooseBotMove(state, player.id, bot(style), sure);
          if (action === null) continue;
          expect(applyAction(state, player.id, action).ok).toBe(true);
          if (action.type === "bid") bids++;
        }
      }
    }
    expect(bids).toBeGreaterThan(50);
  });

  it("never offers a tile action on a tile the engine wouldn't allow", () => {
    const state = position({ type: "awaitingEndTurn" }, (game) => {
      p(game, "p1").cash = 5000;
      giveSet(game, "p1", ORANGE);
    });
    const action = move(state, "bold") as { type: "build"; tileIndex: number };
    expect(actionTiles(state, "p1", "build")).toContain(action.tileIndex);
    expect(availableActions(state, "p1")).toContain("build");
    expect((BOARD[action.tileIndex] as PropertyTile).group).toBe("orange");
  });
});
