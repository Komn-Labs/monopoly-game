/**
 * Last Encore's words (docs/THEMES.md, sections 4 and 5): the world tour of the band Neon Talons, from their first
 * night to the last stage. All invented for this game; three names were changed because a web search found a real
 * place or festival with them, so search for a new one before using it. Each card does what the card in the same
 * place does on every board (cards.ts).
 */
import type { ThemeWords } from "./words.js";

const PASS_CARD = "All-access pass. Keep it to walk out of the Security Room.";

export const LAST_ENCORE_WORDS: ThemeWords = {
  money: "$",
  tiles: [
    // Bottom row (right to left): 0 to 10
    "Opening Night", "Noisy Garage", "Merch Crate", "The Leaky Shed", "Manager's Cut", "Tour Bus",
    "Blue Cellar", "Backstage Pass", "The Neon Rat", "Static Lounge", "Security Room",
    // Left column (bottom to top): 11 to 20
    "Campus Hall", "Power Generator", "The Pink Amp", "Union Basement", "Night Train",
    "Dustbowl Fest", "Merch Crate", "Marigold Field", "Bonfire Park", "Day Off",
    // Top row (left to right): 21 to 30
    "Velvet Theatre", "Backstage Pass", "Crimson Hall", "Ruby Playhouse", "Cargo Jet",
    "Harbour Arena", "Goldcoast Dome", "Sound System", "Lighthouse Arena", "Thrown Out",
    // Right column (top to bottom): 31 to 39
    "Emerald Stadium", "Skyline Stadium", "Merch Crate", "Monsoon Bowl", "Gear Truck",
    "Backstage Pass", "Midnight Citadel", "Smashed Guitar", "The Last Stage",
  ],
  decks: {
    chance: {
      name: "Backstage Pass",
      cards: [
        "The crowd wants you back. Go to Opening Night.",
        "The bus is leaving. Go to the Tour Bus.",
        "Sleep on the way. Go to the Night Train.",
        "Sold out tonight. Go to Velvet Theatre.",
        "Old friends are playing. Go to Union Basement.",
        "You're headlining! Go to The Last Stage.",
        "Feedback squeal. Go to the Sound System.",
        "You left your pedals behind. Go back 3 tiles.",
        "You jumped the barrier. Go to the Security Room.",
        PASS_CARD,
        "Your song is on a game show. Collect $50.",
        "You win a songwriting prize. Collect $150.",
        "The tour bus is badly parked. Pay $15.",
        "Rehearsal room overtime. Pay $20.",
        "You're the new band leader. Pay each player $50.",
        "Safety check. Pay $25 per amp stack and $100 per main stage.",
      ],
    },
    chest: {
      name: "Merch Crate",
      cards: [
        "The tour begins again. Go to Opening Night.",
        "Your first album goes gold. Collect $200.",
        "Best live act award. Collect $100.",
        "A fan leaves you something in their will. Collect $100.",
        "You sell an old stage jacket. Collect $50.",
        "Session work at a studio. Collect $25.",
        "The van hire refunds your deposit. Collect $20.",
        "Your drumstick sells online. Collect $10.",
        "It's your release party! Collect $10 from every player.",
        "You lost your voice. Pay the doctor $50.",
        "Stage dive gone wrong. Pay $100.",
        "Guitar lessons for the roadie. Pay $50.",
        "Dinner for the whole crew. Pay each player $20.",
        "Stage repairs. Pay $40 per amp stack and $115 per main stage.",
        "Caught on the roof. Go to the Security Room.",
        PASS_CARD,
      ],
    },
  },
  house: { a: "an amp stack", one: "amp stack", many: "amp stacks" },
  hotel: { a: "a main stage", one: "main stage", many: "main stages" },
  jail: { place: "the Security Room", the: "the Security Room" },
  jailCard: { a: "an all-access pass", one: "all-access pass", many: "all-access passes", full: { a: "an all-access pass", one: "all-access pass" } },
  jailFine: "security fine",
  fine: "fine",
  taxPaid: { income: "Manager's Cut", luxury: "for the smashed guitar" },
  holiday: "a day off",
};
