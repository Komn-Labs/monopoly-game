/**
 * The words of the theme a game is played in: every tile name, card text and
 * word for a building or jail that a player reads comes from here, in the
 * engine's messages and on the screen. No rule reads them.
 */
import type { CardDeck } from "./cards.js";
import type { GameSettings } from "./config.js";
import { CITY_WORDS } from "./themes/city.js";
import { KINGDOM_WORDS } from "./themes/kingdom.js";
import { LAST_ENCORE_WORDS } from "./themes/lastEncore.js";
import { DEFAULT_THEME, type ThemeId } from "./themes.js";
import type { Counted, ThemeWords } from "./themes/words.js";

/** Each theme's words. */
export const WORDS: Readonly<Record<ThemeId, ThemeWords>> = { city: CITY_WORDS, lastEncore: LAST_ENCORE_WORDS, kingdom: KINGDOM_WORDS };

/** A game, or as much of one as says which theme it is played in. */
export interface Themed {
  settings: Pick<GameSettings, "themeId">;
}

export const wordsOf = (game: Themed): ThemeWords => WORDS[game.settings.themeId];

/** What this game calls a tile. `none`: what to say for a number that is no tile. */
export const tileName = (game: Themed, tileIndex: number, none = `tile ${tileIndex}`): string => wordsOf(game).tiles[tileIndex] ?? none;

/** A tile's name for ourselves, outside any one game (the admin page's sums, the game checker's reports): the default theme's. Never for a player: that is `tileName`. */
export const plainTileName = (tileIndex: number): string => WORDS[DEFAULT_THEME].tiles[tileIndex] ?? `tile ${tileIndex}`;

export const deckName = (game: Themed, deck: CardDeck): string => wordsOf(game).decks[deck].name;

/** What a card says. `cardId` is its place in the deck, as in a `drewCard` event. */
export const cardText = (game: Themed, deck: CardDeck, cardId: number): string => wordsOf(game).decks[deck].cards[cardId] ?? "?";

/** "1 house", "3 houses". */
export const counted = (count: number, thing: Counted): string => `${count} ${count === 1 ? thing.one : thing.many}`;

/** An amount with a theme's sign: "$1,500", or "−$40" below zero. */
export function moneyIn(words: ThemeWords, amount: number): string {
  const size = Math.abs(amount);
  // The commas by hand: the first toLocaleString of a page takes about 15 ms, too long for a bot's decision. (Only an average has a fraction.)
  const digits = Number.isInteger(size) ? String(size).replace(/\B(?=(\d{3})+$)/g, ",") : size.toLocaleString("en-US");
  const written = `${words.money}${digits}`;
  return amount < 0 ? `−${written}` : written;
}

/** Money as the players of this game read it. */
export const formatMoney = (amount: number, game: Themed): string => moneyIn(wordsOf(game), amount);

/** Money outside any one game (the pages before a game, the loading page, the admin page): the default theme's. In a game it is `formatMoney`. */
export const plainMoney = (amount: number): string => moneyIn(WORDS[DEFAULT_THEME], amount);
