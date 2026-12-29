/**
 * A theme that exists only in tests, with no word of Model city's in it. A game
 * played in it that still says "Jail" or "Mudbrook" has a word written into the
 * code instead of asked from the theme.
 */
import { CARDS } from "../cards.js";
import { BOARD } from "../board.js";
import { CITY_WORDS } from "../themes/city.js";
import type { ThemeId } from "../themes.js";
import type { ThemeWords } from "../themes/words.js";
import { WORDS } from "../words.js";

const DECKS = { chance: "Zorp", chest: "Quib" };

export const MADE_UP: ThemeWords = {
  money: "£",
  tiles: BOARD.map((tile, i) => (tile.type === "chance" || tile.type === "chest" ? DECKS[tile.type] : `Plork ${i}`)),
  decks: {
    chance: { name: DECKS.chance, cards: CARDS.chance.map((_, id) => `Zorp says ${id}.`) },
    chest: { name: DECKS.chest, cards: CARDS.chest.map((_, id) => `Quib says ${id}.`) },
  },
  house: { a: "an igloo", one: "igloo", many: "igloos" },
  hotel: { a: "an iceberg", one: "iceberg", many: "icebergs" },
  jail: { place: "the fridge", the: "the fridge" },
  jailCard: { a: "a thaw pass", one: "thaw pass", many: "thaw passes", full: { a: "a sunny thaw pass", one: "sunny thaw pass" } },
  jailFine: "thaw fee",
  fine: "fee",
  taxPaid: { income: "in blips", luxury: "in blops" },
  holiday: "a snow day",
};

/** Runs `play` with other words in place of a theme's own, and puts them back. */
export function withWords<T>(other: ThemeWords, play: () => T, theme: ThemeId = "city"): T {
  const words = WORDS as Record<ThemeId, ThemeWords>;
  const own = words[theme];
  words[theme] = other;
  try {
    return play();
  } finally {
    words[theme] = own;
  }
}

/** Every word of Model city's that a game in another theme must not say. "Start" only with its capital: "start a new game" is fine. */
const CITY_NAMES = [...new Set(CITY_WORDS.tiles)].sort((a, b) => b.length - a.length);
const THINGS = /\b(houses?|hotels?|jail|holiday)\b/i;

/** The words of Model city's in what a game played in `words` said, or none. Its `$` and its "fine" are two, unless this theme says them too. */
export function cityWordsIn(said: string, words: ThemeWords): string[] {
  const names = CITY_NAMES.filter((name) => new RegExp(`\\b${name}\\b`).test(said));
  const thing = THINGS.exec(said)?.[0];
  const sign = words.money !== CITY_WORDS.money && said.includes(CITY_WORDS.money) ? [CITY_WORDS.money] : [];
  const fine = words.fine !== CITY_WORDS.fine && /\bfines?\b/.test(said) ? [CITY_WORDS.fine] : [];
  return [...names, ...fine, ...(thing ? [thing] : []), ...sign];
}
