/**
 * The lobby's pictures (docs/MODEL-CITY.md). They belong to the lobby, not to a
 * theme: everyone sees the same lobby, whichever theme the host picks.
 */
import type { ThemeId } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";
import chipUrl from "../assets/lobby/chip.webp";
import dieUrl from "../assets/lobby/die.webp";
import nightEyesUrl from "../assets/lobby/night-eyes.webp";
import nightLightsUrl from "../assets/lobby/night-lights.webp";
import nightStreetUrl from "../assets/lobby/night-street.webp";
import openSeatUrl from "../assets/lobby/open-seat.webp";
import themeCityUrl from "../assets/lobby/theme-city.webp";
import themeGeneralUrl from "../assets/lobby/theme-general.webp";

const PLAYERS = import.meta.glob<string>("../assets/lobby/player-*.webp", { eager: true, query: "?url", import: "default" });

/** The home and invite pages' street at night, and two see-through layers over it: the windows that flicker and the pieces' red eyes. */
export const NIGHT_STREET = nightStreetUrl;
export const NIGHT_LIGHTS = nightLightsUrl;
export const NIGHT_EYES = nightEyesUrl;

/** A betting chip and a die, falling past the street. */
export const CHIP_PICTURE = chipUrl;
export const DIE_PICTURE = dieUrl;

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

/** Starts fetching every piece's picture, so picking another one needn't wait for it. */
export function preloadPlayerPictures(): void {
  for (const url of Object.values(PLAYERS)) new Image().src = url;
}
