/**
 * Crownmere's words (docs/CROWNMERE.md, sections 3 and 4): a medieval kingdom, its places as in the owner's picture of the
 * board. The theme's id is `kingdom`, whatever it is called. A web search found no other board game with these places;
 * search for a new one before using it. Each card does what the card in the same place does on every board (cards.ts).
 */
import type { ThemeWords } from "./words.js";

const PARDON = "Royal pardon. Keep it to walk out of the Dungeon.";

export const KINGDOM_WORDS: ThemeWords = {
  money: "£",
  tiles: [
    // Bottom row (right to left): 0 to 10
    "Crown Gate", "Goldmead Village", "Royal Coffer", "Blackfirth Village", "The King's Tallage", "Mistshore Port",
    "Lakesend Village", "Raven's Tidings", "Cloudspire Citadel", "Highcliff Keep", "The Dungeon",
    // Left column (bottom to top): 11 to 20
    "Rosehaven Village", "Ironvale Mine", "Petalford Mill", "Briarwick Keep", "Moonwell Port",
    "Stonebrook Village", "Royal Coffer", "Cinderkeep Hold", "Starfall Citadel", "Wayfarer's Rest",
    // Top row (left to right): 21 to 30
    "Rivermoor Keep", "Raven's Tidings", "Redspire Citadel", "Suncrest Keep", "Deepwater Port",
    "Valebridge Mill", "Aurelmere Citadel", "Sunvale Mine", "Highfield Keep", "Seized by the Jailer",
    // Right column (top to bottom): 31 to 39
    "Lionreach Village", "Greenford Keep", "Royal Coffer", "Oakheart Village", "Rivermarch Port",
    "Raven's Tidings", "Eldercrest Citadel", "Crown Tithe", "Stormhaven Keep",
  ],
  decks: {
    chance: {
      name: "Raven's Tidings",
      cards: [
        "The heralds call you home. Advance to Crown Gate.",
        "A fair wind at last. Advance to Mistshore Port.",
        "The night ship is leaving. Advance to Moonwell Port.",
        "There's a feast on the moor. Advance to Rivermoor Keep.",
        "The hunt is on! Advance to Briarwick Keep.",
        "The king calls his council. Advance to Stormhaven Keep.",
        "The miners found something shiny. Advance to Sunvale Mine.",
        "Your map was upside down. Go back 3 tiles.",
        "You insulted the royal cook. Go straight to the Dungeon.",
        PARDON,
        "Your ballad is sung in every tavern. Collect £50.",
        "You win the archery contest. Collect £150.",
        "Your horse ate the bishop's roses. Pay £15.",
        "You sat on the bard's lute. Pay £20.",
        "You're the new lord mayor. Pay each player £50.",
        "The royal builder inspects your walls. Pay £25 per cottage and £100 per stronghold.",
      ],
    },
    chest: {
      name: "Royal Coffer",
      cards: [
        "A new year begins in the kingdom. Advance to Crown Gate.",
        "You find a chest under the old oak. Collect £200.",
        "Your pig wins first prize at the fair. Collect £100.",
        "A distant baron remembers you in his will. Collect £100.",
        "You sell a slightly dented suit of armour. Collect £50.",
        "You paint the queen's portrait, and she likes it. Collect £25.",
        "The tax collector counted twice. Collect £20.",
        "You come second in the egg race. Collect £10.",
        "You are knighted today! Collect £10 from every player.",
        "The healer used too many leeches. Pay £50.",
        "You fell off your horse at the tournament. Pay £100.",
        "Sword lessons, and a new hat for the teacher. Pay £50.",
        "You lost a bet with the jester. Pay each player £20.",
        "A dragon sat on your roofs. Pay £40 per cottage and £115 per stronghold.",
        "You fished in the king's pond. Go straight to the Dungeon.",
        PARDON,
      ],
    },
  },
  house: { a: "a cottage", one: "cottage", many: "cottages" },
  hotel: { a: "a stronghold", one: "stronghold", many: "strongholds" },
  jail: { place: "the Dungeon", the: "the Dungeon" },
  jailCard: { a: "a royal pardon", one: "royal pardon", many: "royal pardons", full: { a: "a royal pardon", one: "royal pardon" } },
  jailFine: "ransom",
  fine: "ransom",
  taxPaid: { income: "for the King's Tallage", luxury: "for the Crown Tithe" },
  holiday: "leave",
};
