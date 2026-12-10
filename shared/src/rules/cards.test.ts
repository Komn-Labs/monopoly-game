import { describe, expect, it } from "vitest";
import {
  BOARD,
  CARDS,
  CARD_DECKS,
  JAIL_CARD_ID,
  JAIL_INDEX,
  LAND_ON_START_BONUS,
  PASS_START_BONUS,
  type CardDeck,
  type CardEffect,
  type DiceRoll,
  type GameState,
} from "../index.js";
import { atStage, newGame, play, withRolls, turnActions } from "../testUtils.js";
import { clonePlain } from "../clone.js";
import { seedRng } from "../rng.js";
import { drawCard } from "./drawCard.js";

const SURPRISE_AT_7 = 7; // reached from Start with [3, 4]
const TREASURE_AT_17 = 17; // reached from 10 with [3, 4]

/** Id of the first card in a deck matching `match`. */
function cardId(deck: CardDeck, match: (effect: CardEffect) => boolean): number {
  const id = CARDS[deck].findIndex((card) => match(card.effect));
  if (id < 0) throw new Error("No such card");
  return id;
}

const byText = (deck: CardDeck, text: string) => CARDS[deck].findIndex((card) => card.text.includes(text));

/** Make a card the only one left in its deck, so it is the next drawn. Changes `game`. */
function stack(game: GameState, deck: CardDeck, id: number): GameState {
  game.decks[deck] = [id];
  return game;
}

/** p1 stands on `from`, rolls `dice` and lands on a card tile whose top card is `id`. */
function draw(deck: CardDeck, id: number, options: { from?: number; dice?: DiceRoll; game?: GameState } = {}) {
  const { from = deck === "chance" ? 0 : 10, dice = [3, 4], game = newGame(3) } = options;
  stack(game, deck, id);
  game.players[0]!.position = from;
  return play(withRolls(game, dice), "roll");
}

const cash = (state: GameState) => state.players.map((p) => p.cash);

describe("the card decks", () => {
  it.each(CARD_DECKS)("%s has 16 cards with exactly one jail card", (deck) => {
    expect(CARDS[deck]).toHaveLength(16);
    expect(CARDS[deck].filter((card) => card.effect.kind === "jailCard")).toHaveLength(1);
    expect(CARDS[deck][JAIL_CARD_ID[deck]]!.effect.kind).toBe("jailCard");
  });

  it.each(CARD_DECKS)("%s has unique, non-empty texts", (deck) => {
    const texts = CARDS[deck].map((card) => card.text);
    expect(texts.every((text) => text.trim().length > 0)).toBe(true);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it.each(CARD_DECKS)("%s: every card's text matches its effect", (deck) => {
    for (const { text, effect } of CARDS[deck]) {
      if (effect.kind === "moveTo") {
        const name = BOARD[effect.tileIndex]!.name;
        expect(text.includes(name), `"${text}" should name ${name}`).toBe(true);
      }
      if ("amount" in effect) {
        expect(Number.isInteger(effect.amount) && effect.amount > 0).toBe(true);
        expect(text).toContain(`$${effect.amount}`);
      }
      if (effect.kind === "moveBack") expect(text).toContain(String(effect.steps));
      if (effect.kind === "repairs") expect(text).toContain(`$${effect.perHouse}`);
    }
  });
});

/** p1 draws from `deck` `times` times in a row, straight from the rule; returns the cards drawn. */
function drawMany(game: GameState, deck: CardDeck, times: number): number[] {
  const drawn: number[] = [];
  for (let i = 0; i < times; i++) {
    const draft = clonePlain(game);
    const event = drawCard(draft, draft.players[0]!, deck, () => []).find((e) => e.type === "drewCard");
    if (event?.type !== "drewCard") throw new Error("No card drawn");
    drawn.push(event.cardId);
    Object.assign(game, { decks: draft.decks, rng: draft.rng, players: draft.players });
    // Keep the test about the deck: whatever the card did, p1 holds no jail card unless the test says so.
    game.players[0]!.jailCards = [];
  }
  return drawn;
}

const allIds = Array.from({ length: 16 }, (_, id) => id);

describe("a deck's rounds", () => {
  it.each(CARD_DECKS)("%s: a round draws every card once, in an order nobody can know from the deck", (deck) => {
    const game = newGame(2);
    const round = drawMany(game, deck, 16);

    expect([...round].sort((a, b) => a - b)).toEqual(allIds);
    expect(round).not.toEqual(allIds);
    expect(game.decks[deck]).toEqual([]);
  });

  it("the cards picked come from the game's generator", () => {
    const one = newGame(2);
    const two = newGame(2);
    two.rng = seedRng("another seed");

    expect(drawMany(clonePlain(one), "chance", 8)).toEqual(drawMany(clonePlain(one), "chance", 8));
    expect(drawMany(one, "chance", 8)).not.toEqual(drawMany(two, "chance", 8));
  });

  it("removes the card drawn and keeps the rest lowest first", () => {
    const game = newGame(2);
    const [first] = drawMany(game, "chest", 1);

    expect(game.decks.chest).toEqual(allIds.filter((id) => id !== first));
  });

  it("starts a new round with every card once all are drawn", () => {
    const game = newGame(2);
    drawMany(game, "chance", 16);
    const next = drawMany(game, "chance", 1)[0]!;

    expect(game.decks.chance).toEqual(allIds.filter((id) => id !== next));
  });

  it("a new round leaves out a jail card a player holds, so it can't be drawn twice", () => {
    const game = newGame(2);
    game.decks.chest = [];
    game.players[1]!.jailCards = ["chest"];
    const round = drawMany(game, "chest", 15);

    expect(round).not.toContain(JAIL_CARD_ID.chest);
    expect([...round].sort((a, b) => a - b)).toEqual(allIds.filter((id) => id !== JAIL_CARD_ID.chest));
  });

  it("a used jail card is back in the next round", () => {
    const game = newGame(2);
    game.decks.chance = [];
    game.players[1]!.jailCards = ["chance"];
    drawMany(game, "chance", 1);
    game.players[1]!.jailCards = []; // used
    drawMany(game, "chance", 14);
    const next = drawMany(game, "chance", 16);

    expect(next).toContain(JAIL_CARD_ID.chance);
  });
});

describe("drawing a card", () => {
  it("takes a card left in the deck, applies it, and counts it as drawn", () => {
    const id = byText("chance", "bike-sharing");
    const { state, events } = draw("chance", id);

    expect(state.players[0]!.position).toBe(SURPRISE_AT_7);
    // It was the last card of the round: the next draw starts a new one.
    expect(state.decks.chance).toEqual([]);
    expect(events.slice(2)).toEqual([
      { type: "drewCard", playerId: "p1", deck: "chance", cardId: id },
      { type: "payment", from: "bank", to: "p1", amount: 50, reason: "card" },
    ]);
  });

  it("works on Treasure tiles too", () => {
    const id = byText("chest", "savings account");
    const { state } = draw("chest", id);

    expect(state.players[0]).toMatchObject({ position: TREASURE_AT_17, cash: 1700 });
  });

  it("keeps the extra roll after doubles", () => {
    // [1, 1] from Start lands on Treasure at 2.
    const { state } = draw("chest", byText("chest", "Tax refund"), { from: 0, dice: [1, 1] });

    expect(state.players[0]!.position).toBe(2);
    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
  });
});

describe("card effects", () => {
  it("pay: a fee to the bank", () => {
    const { state, events } = draw("chance", byText("chance", "Parking ticket"));

    expect(state.players[0]!.cash).toBe(1485);
    expect(events.at(-1)).toMatchObject({ type: "payment", to: "bank", amount: 15 });
  });

  it("pay: into the Holiday pot when that setting is on", () => {
    const { state } = draw("chance", byText("chance", "Parking ticket"), { game: newGame(3, { holidayPot: true }) });

    expect(state.holidayPot).toBe(15);
  });

  it("moveTo: advance to Start collects the bonus for landing on it", () => {
    const { state, events } = draw("chance", byText("chance", "Advance to Start"));

    expect(state.players[0]).toMatchObject({ position: 0, cash: 1500 + LAND_ON_START_BONUS });
    expect(events).toContainEqual({ type: "payment", from: "bank", to: "p1", amount: LAND_ON_START_BONUS, reason: "landedOnStart" });
    expect(events).toContainEqual({ type: "moved", playerId: "p1", from: 7, to: 0, steps: 33 });
  });

  it("moveTo: passing Start on the way collects the bonus", () => {
    // Surprise at 36 (from 29 with [3, 4]) → North Station at 5.
    const { state } = draw("chance", byText("chance", "North Station"), { from: 29 });

    expect(state.players[0]).toMatchObject({ position: 5, cash: 1500 + PASS_START_BONUS });
  });

  it("moveTo: an unowned tile is offered for sale", () => {
    const { state } = draw("chance", byText("chance", "Royal Heights"));

    expect(state.players[0]!.position).toBe(39);
    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: 39 });
  });

  it("moveTo: an owned tile charges rent", () => {
    const game = newGame(3);
    game.properties[21]!.owner = "p2"; // Ember Road, rent 18
    const { state } = draw("chance", byText("chance", "Ember Road"), { game });

    expect(cash(state)).toEqual([1482, 1518, 1500]);
  });

  it("moveTo: a utility charges rent using the roll that started the turn", () => {
    const game = newGame(3);
    game.properties[28]!.owner = "p2"; // Water Works, 4 × 7
    const { state } = draw("chance", byText("chance", "Water Works"), { game });

    expect(cash(state)).toEqual([1472, 1528, 1500]);
  });

  it("moveBack: goes back without the Start bonus and applies the new tile", () => {
    // Surprise at 7 → back 3 → Income Tax at 4, where the player chooses how to pay.
    const { state, events } = draw("chance", byText("chance", "Go back 3"));

    expect(state.players[0]).toMatchObject({ position: 4, cash: 1500 });
    expect(state.turn.stage).toEqual({ type: "awaitingTaxChoice", tileIndex: 4 });
    expect(events).toContainEqual({ type: "moved", playerId: "p1", from: 7, to: 4, steps: -3 });
  });

  it("moveBack: can land on another card tile and draw again", () => {
    // Surprise at 36 → back 3 → Treasure at 33.
    const game = stack(newGame(3), "chest", byText("chest", "Tax refund"));
    const { state, events } = draw("chance", byText("chance", "Go back 3"), { from: 29, game });

    expect(state.players[0]).toMatchObject({ position: 33, cash: 1520 });
    expect(events.filter((e) => e.type === "drewCard")).toHaveLength(2);
  });

  it("goToJail: straight to jail, no Start bonus, turn over", () => {
    const { state, events } = draw("chance", cardId("chance", (e) => e.kind === "goToJail"));

    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, inJail: true, cash: 1500 });
    expect(events.at(-1)).toEqual({ type: "wentToJail", playerId: "p1", reason: "card" });
    expect(turnActions(state, "p1")).toEqual(["endTurn"]);
  });

  it("goToJail: cancels the extra roll from doubles", () => {
    const { state } = draw("chest", cardId("chest", (e) => e.kind === "goToJail"), { from: 0, dice: [1, 1] });

    expect(state.turn).toMatchObject({ rollAgain: false, stage: { type: "awaitingEndTurn" } });
  });

  it("jailCard: the player keeps it, out of the deck, and can use it later", () => {
    const { state } = draw("chance", JAIL_CARD_ID.chance);

    expect(state.players[0]!.jailCards).toEqual(["chance"]);
    expect(state.decks.chance).not.toContain(JAIL_CARD_ID.chance);

    // Later, p1 is in jail at the start of a turn and uses the card.
    const jailed = atStage(state, { type: "awaitingRoll" });
    jailed.players = jailed.players.map((p, i) => (i === 0 ? { ...p, position: JAIL_INDEX, inJail: true } : p));
    const used = play(jailed, "useJailCard").state;

    expect(used.players[0]).toMatchObject({ inJail: false, jailCards: [] });
    // Used, it counts as drawn: it is back from the deck's next round.
    expect(used.decks.chance).toEqual(state.decks.chance);
  });

  it("collectFromEach: every other player still in the game pays", () => {
    const game = newGame(3);
    game.players[2]!.bankrupt = true;
    const { state } = draw("chest", cardId("chest", (e) => e.kind === "collectFromEach"), { game });

    expect(cash(state)).toEqual([1510, 1490, 1500]);
  });

  it("payEach: pays every other player still in the game", () => {
    const { state } = draw("chance", cardId("chance", (e) => e.kind === "payEach"));

    expect(cash(state)).toEqual([1400, 1550, 1550]);
  });

  it("repairs: pays per house and per hotel owned", () => {
    const game = newGame(3);
    Object.assign(game.properties[1]!, { owner: "p1", buildings: 2 });
    Object.assign(game.properties[3]!, { owner: "p1", buildings: 5 }); // hotel
    Object.assign(game.properties[6]!, { owner: "p2", buildings: 4 }); // not p1's
    const { state } = draw("chance", cardId("chance", (e) => e.kind === "repairs"), { game });

    // $25 × 2 houses + $100 × 1 hotel
    expect(state.players[0]!.cash).toBe(1350);
  });

  it("repairs: costs nothing (and records no payment) without buildings", () => {
    const { state, events } = draw("chance", cardId("chance", (e) => e.kind === "repairs"));

    expect(state.players[0]!.cash).toBe(1500);
    expect(events.some((e) => e.type === "payment")).toBe(false);
  });
});
