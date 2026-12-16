/**
 * The lobby's pictures (docs/MODEL-CITY.md). They belong to the lobby, not to a
 * theme: everyone sees the same lobby, whichever theme the host picks.
 */
import type { ThemeId } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";
import cityUrl from "../assets/lobby/city.webp";
import openSeatUrl from "../assets/lobby/open-seat.webp";
import themeCityUrl from "../assets/lobby/theme-city.webp";
import themeGeneralUrl from "../assets/lobby/theme-general.webp";

const PLAYERS = import.meta.glob<string>("../assets/lobby/player-*.webp", { eager: true, query: "?url", import: "default" });

/** The board as a toy city: the home and invite pages. */
export const CITY_PICTURE = cityUrl;

/** A stand nobody has taken yet. */
export const OPEN_SEAT = openSeatUrl;

/** A player's piece as a big figure on its stand. */
export function playerPicture(piece: TokenName): string {
  const url = PLAYERS[`../assets/lobby/player-${piece}.webp`];
  if (!url) throw new Error(`The lobby has no picture of the ${piece}`);
  return url;
}

/** The same corner of the board in each theme. */
export const THEME_PICTURES: Readonly<Record<ThemeId, string>> = { general: themeGeneralUrl, city: themeCityUrl };
