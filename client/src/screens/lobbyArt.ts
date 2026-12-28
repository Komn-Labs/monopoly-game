/**
 * The lobby's pictures (docs/MODEL-CITY.md). They belong to the lobby, not to a
 * theme: everyone sees the same lobby, whichever theme the host picks.
 */
import type { TokenName } from "../board/PlayerToken.js";
import chipUrl from "../assets/lobby/chip.webp";
import dieUrl from "../assets/lobby/die.webp";
import nightEyesUrl from "../assets/lobby/night-eyes.webp";
import nightEyesPhoneUrl from "../assets/lobby/night-eyes-phone.webp";
import nightLightsUrl from "../assets/lobby/night-lights.webp";
import nightLightsPhoneUrl from "../assets/lobby/night-lights-phone.webp";
import nightStreetUrl from "../assets/lobby/night-street.webp";
import nightStreetPhoneUrl from "../assets/lobby/night-street-phone.webp";
import homeBoardUrl from "../assets/home/board.avif";
import homeBoardPhoneUrl from "../assets/home/board-phone.avif";
import homeDie1Url from "../assets/home/die-1.avif";
import homeDie2Url from "../assets/home/die-2.avif";
import homeLogoUrl from "../assets/home/logo.avif";
import keymaskUrl from "../assets/home/keymask.avif";
import keymaskPhoneUrl from "../assets/home/keymask-phone.avif";
import regentUrl from "../assets/home/regent.avif";
import regentPhoneUrl from "../assets/home/regent-phone.avif";
import skyUrl from "../assets/home/sky.avif";
import skyPhoneUrl from "../assets/home/sky-phone.avif";
import type { TwoSizes } from "./TurningPicture.js";

const PLAYERS = import.meta.glob<string>("../assets/lobby/player-*.webp", { eager: true, query: "?url", import: "default" });
const STANDS = import.meta.glob<string>("../assets/lobby/stand-*.webp", { eager: true, query: "?url", import: "default" });

/**
 * The invite page's street at night, and two see-through layers over it: the windows that flicker and the
 * pieces' red eyes. `phone`: the middle of each, as high, three quarters as wide as high: all that a page as narrow as a
 * phone shows of it (13.7). All three change together, or the layers wouldn't lie on the street.
 */
export const NIGHT_STREET = { wide: nightStreetUrl, phone: nightStreetPhoneUrl };
export const NIGHT_LIGHTS = { wide: nightLightsUrl, phone: nightLightsPhoneUrl };
export const NIGHT_EYES = { wide: nightEyesUrl, phone: nightEyesPhoneUrl };

/** A betting chip and a die, falling past the street. */
export const CHIP_PICTURE = chipUrl;
export const DIE_PICTURE = dieUrl;

/**
 * The home page (11.11): the night over the castles, the board in 3D as the table, and the two heroes on it, each a layer of its
 * own. `phone`: smaller, and the sky another cut, with the moon lower. AVIF, half as large as WebP. How they were made:
 * `~/monopoly-game-art/home-page/` (not in this repository).
 */
export const HOME_SKY: TwoSizes = { wide: skyUrl, phone: skyPhoneUrl };
export const HOME_BOARD: TwoSizes = { wide: homeBoardUrl, phone: homeBoardPhoneUrl };
export const HOME_KEYMASK: TwoSizes = { wide: keymaskUrl, phone: keymaskPhoneUrl };
export const HOME_REGENT: TwoSizes = { wide: regentUrl, phone: regentPhoneUrl };
export const HOME_DICE = [homeDie1Url, homeDie2Url] as const;

/** The game's name as a picture, and the name it says: with another name the page writes that one itself (name.ts). */
export const HOME_LOGO = { says: "Spinit", url: homeLogoUrl };

/** A player's piece as a big figure on its stand (the setup page). */
export function playerPicture(piece: TokenName): string {
  const url = PLAYERS[`../assets/lobby/player-${piece}.webp`];
  if (!url) throw new Error(`The lobby has no picture of the ${piece}`);
  return url;
}

/**
 * A piece's stand in its colour, empty: the waiting room stands the piece on it
 * and lets it move (StageFigure.tsx).
 */
export function standPicture(piece: TokenName): string {
  const url = STANDS[`../assets/lobby/stand-${piece}.webp`];
  if (!url) throw new Error(`The lobby has no stand for the ${piece}`);
  return url;
}

/** Starts fetching pictures, so picking another piece needn't wait for them. */
export function preload(urls: Iterable<string>): void {
  for (const url of urls) new Image().src = url;
}
