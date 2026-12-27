/**
 * What the cards of the two decks do. What they say comes from the game's theme
 * (`cardText` in words.ts), in the same order. Keep exactly one "jailCard" per
 * deck (the tests check the structure).
 */
import { tileNamed } from "./board.js";

/** "chance" is Model city's Surprise deck, "chest" its Treasure deck (named after their tile types). */
export type CardDeck = "chance" | "chest";

export const CARD_DECKS: readonly CardDeck[] = ["chance", "chest"];

export type CardEffect =
  /** Collect money from the bank. */
  | { kind: "gain"; amount: number }
  /** Pay a fee (to the bank, or the Holiday pot when that setting is on). */
  | { kind: "pay"; amount: number }
  /** Move forward to a tile, collecting the Start bonus if passing it. */
  | { kind: "moveTo"; tileIndex: number }
  /** Move back a number of tiles (no Start bonus). */
  | { kind: "moveBack"; steps: number }
  | { kind: "goToJail" }
  /** Keep this card; use it later to leave jail. */
  | { kind: "jailCard" }
  | { kind: "collectFromEach"; amount: number }
  | { kind: "payEach"; amount: number }
  /** Pay for each house and hotel you own. */
  | { kind: "repairs"; perHouse: number; perHotel: number };

export interface Card {
  effect: CardEffect;
}

const moveTo = (name: string): CardEffect => ({ kind: "moveTo", tileIndex: tileNamed(name) });

export const CARDS: Record<CardDeck, readonly Card[]> = {
  chance: [
    { effect: moveTo("Start") },
    { effect: moveTo("North Station") },
    { effect: moveTo("East Station") },
    { effect: moveTo("Ember Road") },
    { effect: moveTo("Petal Park") },
    { effect: moveTo("Royal Heights") },
    { effect: moveTo("Water Works") },
    { effect: { kind: "moveBack", steps: 3 } },
    { effect: { kind: "goToJail" } },
    { effect: { kind: "jailCard" } },
    { effect: { kind: "gain", amount: 50 } },
    { effect: { kind: "gain", amount: 150 } },
    { effect: { kind: "pay", amount: 15 } },
    { effect: { kind: "pay", amount: 20 } },
    { effect: { kind: "payEach", amount: 50 } },
    { effect: { kind: "repairs", perHouse: 25, perHotel: 100 } },
  ],
  chest: [
    { effect: moveTo("Start") },
    { effect: { kind: "gain", amount: 200 } },
    { effect: { kind: "gain", amount: 100 } },
    { effect: { kind: "gain", amount: 100 } },
    { effect: { kind: "gain", amount: 50 } },
    { effect: { kind: "gain", amount: 25 } },
    { effect: { kind: "gain", amount: 20 } },
    { effect: { kind: "gain", amount: 10 } },
    { effect: { kind: "collectFromEach", amount: 10 } },
    { effect: { kind: "pay", amount: 50 } },
    { effect: { kind: "pay", amount: 100 } },
    { effect: { kind: "pay", amount: 50 } },
    { effect: { kind: "payEach", amount: 20 } },
    { effect: { kind: "repairs", perHouse: 40, perHotel: 115 } },
    { effect: { kind: "goToJail" } },
    { effect: { kind: "jailCard" } },
  ],
};

/** Position in each deck's card list of its "get out of jail" card. */
export const JAIL_CARD_ID: Record<CardDeck, number> = {
  chance: CARDS.chance.findIndex((card) => card.effect.kind === "jailCard"),
  chest: CARDS.chest.findIndex((card) => card.effect.kind === "jailCard"),
};

/**
 * A full deck at the start of a round: every card id, lowest first, except a
 * jail card a player holds. A card is then picked at random as it is drawn.
 */
export function freshDeck(deck: CardDeck, heldJailCard = false): number[] {
  return CARDS[deck].map((_, id) => id).filter((id) => !(heldJailCard && id === JAIL_CARD_ID[deck]));
}
