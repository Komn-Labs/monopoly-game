/** Words that several screens make out of the game's theme (`wordsOf` in @game/shared). */
import { HOLIDAY_INDEX, START_INDEX, tileName, type Themed } from "@game/shared";

/** "the Holiday pot": the pot is named after the tile it waits on. */
export const potName = (game: Themed): string => `the ${tileName(game, HOLIDAY_INDEX)} pot`;

export const startName = (game: Themed): string => tileName(game, START_INDEX);

/** At the start of a line: "in jail" → "In jail". */
export const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
