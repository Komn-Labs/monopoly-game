/**
 * What a theme calls things (docs/THEMES.md): the names of the tiles, the two
 * decks and their cards, and the words for buildings and jail. A theme changes
 * these words and never what they do: prices, rents and card effects are the
 * same in every theme (board.ts, cards.ts), and no rule reads a word.
 */
import type { CardDeck } from "../cards.js";

/** A thing that is counted: "a house", "1 house", "3 houses". */
export interface Counted {
  a: string;
  one: string;
  many: string;
}

export interface DeckWords {
  /** "Surprise". Every tile that draws from the deck has this name too. */
  name: string;
  /** What each card says, in the order of the deck's effects (`CARDS` in cards.ts). */
  cards: readonly string[];
}

export interface ThemeWords {
  /** The sign money is written with, before the number: "$". The card texts write it too. Amounts are the same in every theme. */
  money: string;
  /** The 40 tiles' names, in board order from Start. */
  tiles: readonly string[];
  decks: Readonly<Record<CardDeck, DeckWords>>;
  /** Written small, as inside a sentence. */
  house: Counted;
  hotel: Counted;
  /** `place` follows "in", "to" and "out of": "in jail", "in the Security Room". `the` stands alone: "not the jail!" */
  jail: { place: string; the: string };
  /** The card that lets a player out. `full` is its whole name, where there is room for it: "a get out of jail card". */
  jailCard: Counted & { full: Pick<Counted, "a" | "one"> };
  /** After "pay the": "jail fine". */
  jailFine: string;
  /** The same where it is plain that it is for jail: "Pay $50 fine". */
  fine: string;
  /** What follows "paid $100" for each tax tile: "Income Tax" (the one with a choice), "Luxury Tax". */
  taxPaid: Readonly<Record<"income" | "luxury", string>>;
  /** Follows "on" and "back from": "on holiday". */
  holiday: string;
}
