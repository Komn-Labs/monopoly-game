/**
 * The Surprise and Treasure card decks. Wording is our own: change it freely,
 * but keep exactly one "jailCard" per deck (the tests check the structure).
 */
import { tileNamed } from "./board.js";

/** "chance" is the Surprise deck, "chest" the Treasure deck (named after their tile types). */
export type CardDeck = "chance" | "chest";

export const CARD_DECKS: readonly CardDeck[] = ["chance", "chest"];

export const DECK_NAMES: Record<CardDeck, string> = { chance: "Surprise", chest: "Treasure" };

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
  text: string;
  effect: CardEffect;
}

const moveTo = (name: string): CardEffect => ({ kind: "moveTo", tileIndex: tileNamed(name) });
const JAIL_CARD_TEXT = "Get out of jail free. Keep this card until you need it.";

export const CARDS: Record<CardDeck, readonly Card[]> = {
  chance: [
    { text: "Lucky streak! Advance to Start.", effect: moveTo("Start") },
    { text: "Catch the express train. Advance to North Station.", effect: moveTo("North Station") },
    { text: "Shortcut through the market. Advance to East Station.", effect: moveTo("East Station") },
    { text: "Dinner reservation on Ember Road. Advance there.", effect: moveTo("Ember Road") },
    { text: "Picnic time! Advance to Petal Park.", effect: moveTo("Petal Park") },
    { text: "You're invited to a gala. Advance to Royal Heights.", effect: moveTo("Royal Heights") },
    { text: "Fix a leak at Water Works. Advance there.", effect: moveTo("Water Works") },
    { text: "Wrong turn! Go back 3 tiles.", effect: { kind: "moveBack", steps: 3 } },
    { text: "Caught speeding. Go straight to Jail.", effect: { kind: "goToJail" } },
    { text: JAIL_CARD_TEXT, effect: { kind: "jailCard" } },
    { text: "Your bike-sharing app pays a dividend. Collect $50.", effect: { kind: "gain", amount: 50 } },
    { text: "Your crossword wins first prize. Collect $150.", effect: { kind: "gain", amount: 150 } },
    { text: "Parking ticket. Pay $15.", effect: { kind: "pay", amount: 15 } },
    { text: "Library fine for an overdue book. Pay $20.", effect: { kind: "pay", amount: 20 } },
    { text: "You're elected club treasurer. Pay each player $50.", effect: { kind: "payEach", amount: 50 } },
    {
      text: "Property inspection. Pay $25 per house and $100 per hotel.",
      effect: { kind: "repairs", perHouse: 25, perHotel: 100 },
    },
  ],
  chest: [
    { text: "Advance to Start.", effect: moveTo("Start") },
    { text: "A forgotten savings account turns up. Collect $200.", effect: { kind: "gain", amount: 200 } },
    { text: "Your garden wins first prize at the fair. Collect $100.", effect: { kind: "gain", amount: 100 } },
    { text: "You inherit $100 from a distant cousin.", effect: { kind: "gain", amount: 100 } },
    { text: "You sell an old painting. Collect $50.", effect: { kind: "gain", amount: 50 } },
    { text: "Freelance design job. Collect $25.", effect: { kind: "gain", amount: 25 } },
    { text: "Tax refund. Collect $20.", effect: { kind: "gain", amount: 20 } },
    { text: "Runner-up in a sandcastle contest. Collect $10.", effect: { kind: "gain", amount: 10 } },
    { text: "It's your birthday! Collect $10 from every player.", effect: { kind: "collectFromEach", amount: 10 } },
    { text: "Vet bill for your cat. Pay $50.", effect: { kind: "pay", amount: 50 } },
    { text: "Ambulance ride. Pay $100.", effect: { kind: "pay", amount: 100 } },
    { text: "Cooking class fees. Pay $50.", effect: { kind: "pay", amount: 50 } },
    { text: "Concert tickets for the whole table. Pay each player $20.", effect: { kind: "payEach", amount: 20 } },
    {
      text: "Street repairs. Pay $40 per house and $115 per hotel.",
      effect: { kind: "repairs", perHouse: 40, perHotel: 115 },
    },
    { text: "Tax audit gone wrong. Go straight to Jail.", effect: { kind: "goToJail" } },
    { text: JAIL_CARD_TEXT, effect: { kind: "jailCard" } },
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
