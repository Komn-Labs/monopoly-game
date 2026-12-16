/**
 * Model city: a warm orange page, 3D characters on lacquered coins, and every
 * place as a small model. The pictures are our own (docs/MODEL-CITY.md); their
 * colours and sizes are in city.css.
 */
import { JAIL_CARD_ID, type Tile } from "@game/shared";
import type { Look } from "../look.js";

const byName = (files: Record<string, string>): Map<string, string> =>
  new Map(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]));

const COINS = byName(import.meta.glob<string>("./art/coins/*.webp", { eager: true, query: "?url", import: "default" }));
const FIGURES = byName(import.meta.glob<string>("./art/figures/*.webp", { eager: true, query: "?url", import: "default" }));
const BUILDINGS = byName(import.meta.glob<string>("./art/buildings/*.webp", { eager: true, query: "?url", import: "default" }));
const SCENES = byName(import.meta.glob<string>("./art/scenes/*.svg", { eager: true, query: "?url", import: "default" }));

function picture(from: Map<string, string>, name: string): string {
  const url = from.get(name);
  if (!url) throw new Error(`Model city has no picture called ${name}`);
  return url;
}

/** "Amber Hill" → amber-hill, the name of its scene. */
const sceneName = (tile: Tile) => tile.name.toLowerCase().replaceAll(" ", "-");

/** The cards with a scene of their own; the others share one picture for each deck. */
export const OWN_SCENES: Readonly<Record<string, string>> = {
  "chance:7": "go-back",
  [`chance:${JAIL_CARD_ID.chance}`]: "jail-free",
  "chest:2": "garden",
  [`chest:${JAIL_CARD_ID.chest}`]: "jail-free",
};
const DECK_SCENES = { chance: "card-surprise", chest: "card-treasure" } as const;

export const CITY: Look = {
  coin: (piece) => ({
    whole: picture(COINS, `coin-${piece}`),
    empty: picture(COINS, `empty-${piece}`),
    jumping: picture(COINS, `pop-${piece}`),
  }),
  figure: (piece) => picture(FIGURES, piece),
  house: picture(BUILDINGS, "small-house"),
  hotel: picture(BUILDINGS, "small-hotel"),
  scene: (tile) => SCENES.get(sceneName(tile)),
  cardScene: (deck, cardId) => picture(SCENES, OWN_SCENES[`${deck}:${cardId}`] ?? DECK_SCENES[deck]),
  centre: picture(SCENES, "centre"),
};
