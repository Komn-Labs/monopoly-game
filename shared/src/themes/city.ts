/**
 * Model city's words: the game's own names and cards. All invented for this
 * game; change the wording freely. Two things must stay true, and the tests
 * check them: a card that sends a player to a tile names that tile, and a card
 * about money says the amount its effect has (cards.ts).
 */
import type { ThemeWords } from "./words.js";

const JAIL_CARD = "Get out of jail free. Keep this card until you need it.";

export const CITY_WORDS: ThemeWords = {
  money: "$",
  tiles: [
    // Bottom row (right to left): 0 to 10
    "Start", "Mudbrook", "Treasure", "Clayton Row", "Income Tax", "North Station",
    "Seabreeze", "Surprise", "Coral Bay", "Lagoon Street", "Jail",
    // Left column (bottom to top): 11 to 20
    "Rosewood", "Power Company", "Blossom Avenue", "Petal Park", "East Station",
    "Amber Hill", "Treasure", "Sunset Boulevard", "Citrus Court", "Holiday",
    // Top row (left to right): 21 to 30
    "Ember Road", "Surprise", "Scarlet Square", "Ruby Lane", "South Station",
    "Goldfield", "Honey Way", "Water Works", "Sunbeam Avenue", "Go to Jail",
    // Right column (top to bottom): 31 to 39
    "Evergreen", "Fern Gully", "Treasure", "Jade Plaza", "West Station",
    "Surprise", "Sapphire Bay", "Luxury Tax", "Royal Heights",
  ],
  decks: {
    chance: {
      name: "Surprise",
      cards: [
        "Lucky streak! Advance to Start.",
        "Catch the express train. Advance to North Station.",
        "Shortcut through the market. Advance to East Station.",
        "Dinner reservation on Ember Road. Advance there.",
        "Picnic time! Advance to Petal Park.",
        "You're invited to a gala. Advance to Royal Heights.",
        "Fix a leak at Water Works. Advance there.",
        "Wrong turn! Go back 3 tiles.",
        "Caught speeding. Go straight to Jail.",
        JAIL_CARD,
        "Your bike-sharing app pays a dividend. Collect $50.",
        "Your crossword wins first prize. Collect $150.",
        "Parking ticket. Pay $15.",
        "Library fine for an overdue book. Pay $20.",
        "You're elected club treasurer. Pay each player $50.",
        "Property inspection. Pay $25 per house and $100 per hotel.",
      ],
    },
    chest: {
      name: "Treasure",
      cards: [
        "Advance to Start.",
        "A forgotten savings account turns up. Collect $200.",
        "Your garden wins first prize at the fair. Collect $100.",
        "You inherit $100 from a distant cousin.",
        "You sell an old painting. Collect $50.",
        "Freelance design job. Collect $25.",
        "Tax refund. Collect $20.",
        "Runner-up in a sandcastle contest. Collect $10.",
        "It's your birthday! Collect $10 from every player.",
        "Vet bill for your cat. Pay $50.",
        "Ambulance ride. Pay $100.",
        "Cooking class fees. Pay $50.",
        "Concert tickets for the whole table. Pay each player $20.",
        "Street repairs. Pay $40 per house and $115 per hotel.",
        "Tax audit gone wrong. Go straight to Jail.",
        JAIL_CARD,
      ],
    },
  },
  house: { a: "a house", one: "house", many: "houses" },
  hotel: { a: "a hotel", one: "hotel", many: "hotels" },
  jail: { place: "jail", the: "the jail" },
  jailCard: { a: "a jail card", one: "jail card", many: "jail cards", full: { a: "a get out of jail card", one: "get out of jail card" } },
  jailFine: "jail fine",
  fine: "fine",
  taxPaid: { income: "Income Tax", luxury: "Luxury Tax" },
  holiday: "holiday",
};
