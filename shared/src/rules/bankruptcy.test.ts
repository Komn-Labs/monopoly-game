import { describe, expect, it } from "vitest";
import type { GameAction } from "../actions.js";
import { actionRejection, applyAction, availableActions } from "../applyAction.js";
import { tileNamed } from "../board.js";
import { JAIL_CARD_ID } from "../cards.js";
import { atStage, deepFreeze, giveSet, newGame, play, playAs, withRolls } from "../testUtils.js";
import type { GameState } from "../types.js";
import { bankruptcyCreditor } from "./debt.js";

const MUDBROOK = tileNamed("Mudbrook");
const CLAYTON_ROW = tileNamed("Clayton Row");
const STATION = tileNamed("North Station");
const declare: GameAction = { type: "declareBankruptcy" };

const own = (state: GameState, owner: string, ...tiles: number[]) => {
  for (const index of tiles) state.properties[index]!.owner = owner;
  return state;
};
/** `from` owes `to` $`amount` already, and so has no cash. */
const owing = (state: GameState, from: string, to: string, amount: number) => {
  state.players.find((p) => p.id === from)!.cash = 0;
  state.debts.push({ from, to, amount, reason: "rent" });
  return state;
};
/** p1 owes p2 $500 and has only a mortgaged station and a mortgaged Mudbrook. */
const ruined = () => {
  const state = own(owing(newGame(3), "p1", "p2", 500), "p1", STATION, MUDBROOK);
  state.properties[STATION]!.mortgaged = true;
  state.properties[MUDBROOK]!.mortgaged = true;
  return state;
};

describe("a player who owes another player", () => {
  it("can't declare bankruptcy while something is left to sell or mortgage", () => {
    const state = own(owing(newGame(3), "p1", "p2", 500), "p1", STATION);

    expect(actionRejection(state, "p1", declare)).toEqual({
      code: "notAllowed",
      reason: "You owe Player 2: sell your houses and mortgage your tiles first",
    });
    expect(availableActions(state, "p1")).not.toContain("declareBankruptcy");
  });

  it("hands them all the property, mortgages kept, and is out", () => {
    const { state, events } = play(deepFreeze(ruined()), declare);

    expect(state.players[0]).toMatchObject({ bankrupt: true, cash: 0 });
    expect(state.properties[STATION]).toEqual({ owner: "p2", mortgaged: true, buildings: 0 });
    expect(state.properties[MUDBROOK]).toEqual({ owner: "p2", mortgaged: true, buildings: 0 });
    expect(state.debts).toEqual([]);
    expect(events[0]).toEqual({ type: "wentBankrupt", playerId: "p1", creditorId: "p2", tiles: [MUDBROOK, STATION] });
    // The creditor gets no more cash than was paid.
    expect(state.players[1]!.cash).toBe(1500);
  });

  it("passes the turn on, and the player is left out from then", () => {
    let state = play(ruined(), declare).state;

    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn.stage.type).toBe("awaitingRoll");
    expect(applyAction(state, "p1", { type: "roll" })).toMatchObject({ ok: false, code: "bankrupt" });
    state = play(atStage(state, { type: "awaitingEndTurn" }), "endTurn").state;
    state = play(atStage(state, { type: "awaitingEndTurn" }), "endTurn").state;
    expect(state.currentPlayerIndex).toBe(1); // p2 → p3 → p2
  });

  it("goes to the one owed longest when several are owed", () => {
    const state = own(owing(owing(owing(newGame(4), "p1", "bank", 10), "p1", "p3", 10), "p1", "p2", 90), "p1", STATION);
    state.properties[STATION]!.mortgaged = true;

    expect(bankruptcyCreditor(state, "p1")).toBe("p3");
    expect(play(state, declare).state.properties[STATION]!.owner).toBe("p3");
  });

  it("can be forced into it on landing, with nothing to their name", () => {
    const game = own(newGame(3), "p2", CLAYTON_ROW);
    game.players[0]!.cash = 1;
    const landed = play(withRolls(game, [1, 2]), "roll").state;

    expect(availableActions(landed, "p1")).toContain("declareBankruptcy");
    expect(play(landed, declare).state.players[0]!.bankrupt).toBe(true);
  });
});

describe("a player who owes no player", () => {
  it("may declare bankruptcy with property: it goes back to the bank, free to buy", () => {
    const game = giveSet(own(newGame(3), "p1", STATION), "p1", [MUDBROOK, CLAYTON_ROW]);
    game.properties[MUDBROOK]!.buildings = 1;
    game.properties[STATION]!.mortgaged = true;

    const { state, events } = play(game, declare);

    for (const index of [MUDBROOK, CLAYTON_ROW, STATION]) {
      expect(state.properties[index]).toEqual({ owner: null, mortgaged: false, buildings: 0 });
    }
    expect(state.players[0]!.cash).toBe(0);
    expect(events[0]).toEqual({ type: "payment", from: "p1", to: "bank", amount: 1500, reason: "bankruptcy" });
    expect(events[1]).toMatchObject({ type: "wentBankrupt", creditorId: null });
  });

  it("leaves the debt to the bank or pot behind", () => {
    const state = own(owing(newGame(3), "p1", "bank", 80), "p1", STATION);

    const after = play(state, declare).state;

    expect(after.properties[STATION]!.owner).toBeNull();
    expect(after.debts).toEqual([]);
  });

  it("loses their jail cards: cancelled, they are back from the deck's next round", () => {
    const game = newGame(3);
    game.players[0]!.jailCards = ["chance"];
    game.decks.chance = game.decks.chance.filter((id) => id !== JAIL_CARD_ID.chance);

    const { state } = play(game, declare);

    expect(state.players[0]!.jailCards).toEqual([]);
    expect(state.decks.chance).toEqual(game.decks.chance);
    expect(state.decks.chance).not.toContain(JAIL_CARD_ID.chance);
  });

  it("may declare it while a buy choice waits: the tile stays unsold", () => {
    const state = play(withRolls(newGame(3), [1, 2]), "roll").state;
    expect(state.turn.stage.type).toBe("awaitingBuyDecision");

    const after = play(state, declare).state;

    expect(after.turn.stage.type).toBe("awaitingRoll");
    expect(after.properties[CLAYTON_ROW]!.owner).toBeNull();
  });
});

describe("declaring bankruptcy", () => {
  it("strikes off what others owed the player who leaves", () => {
    const state = owing(newGame(3), "p2", "p1", 40);

    expect(play(state, declare).state.debts).toEqual([]);
  });

  it("cancels the offers the player was part of", () => {
    const offered = play(own(newGame(3), "p1", STATION), {
      type: "offerTrade",
      to: "p2",
      give: { cash: 0, tiles: [STATION], jailCards: 0 },
      get: { cash: 10, tiles: [], jailCards: 0 },
    }).state;

    const { state, events } = play(offered, declare);

    expect(state.offers).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: "tradeCancelled", offerId: 1 });
  });

  it("is only for your own turn, and not during an auction", () => {
    const game = newGame(3);
    expect(applyAction(game, "p2", declare)).toMatchObject({ ok: false, code: "notYourTurn" });

    const declined = play(withRolls(game, [1, 2]), "roll", "decline").state;
    expect(applyAction(declined, "p1", declare)).toMatchObject({ ok: false, code: "wrongStage" });
    // The highest bidder may still leave once their turn comes.
    expect(playAs(declined, "p2", { type: "bid", amount: 2 }).state.turn.stage.type).toBe("auction");
  });

  it("is refused to the last player left", () => {
    const state = newGame(2);
    state.players[0]!.bankrupt = true;
    state.currentPlayerIndex = 1;

    expect(actionRejection(state, "p2", declare)?.reason).toBe("You are the last player in the game");
  });
});
