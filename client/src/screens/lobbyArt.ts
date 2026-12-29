/**
 * The lobby's pictures (docs/MODEL-CITY.md). They belong to the lobby, not to a
 * theme: everyone sees the same lobby, whichever theme the host picks.
 */
import type { TokenName } from "../board/PlayerToken.js";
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
 * The home page and the invite page (11.11, 11.12): the night over the castles, the board in 3D as the table, and the two heroes on it, each a layer of its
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
