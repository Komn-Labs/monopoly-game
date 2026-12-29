import type { Tile } from "@game/shared";

/** The painting of each tile (art/places/), by its number on the board. The names are the places' own (shared/src/themes/kingdom.ts). */
const PAINTINGS: readonly string[] = [
  "crown", "goldmead-village", "chest", "blackfirth-village", "scroll", "mistshore-port", "lakesend-village", "raven", "cloudspire-citadel", "highcliff-keep",
  "gate", "rosehaven-village", "ironvale-mine", "petalford-mill", "briarwick-keep", "moonwell-port", "stonebrook-village", "chest", "cinderkeep-hold", "starfall-citadel",
  "helmet", "rivermoor-keep", "raven", "redspire-citadel", "suncrest-keep", "deepwater-port", "valebridge-mill", "aurelmere-citadel", "sunvale-mine", "highfield-keep",
  "swords", "lionreach-village", "greenford-keep", "chest", "oakheart-village", "rivermarch-port", "raven", "eldercrest-citadel", "scroll", "stormhaven-keep",
];

/** Files of their own, however small: a phone, which never shows them, doesn't fetch them inside the script. */
const FILES = new Map(
  Object.entries(import.meta.glob<string>("./art/places/*.webp", { eager: true, query: "?url&no-inline", import: "default" })).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]),
);

/** Which painting a tile has: every place has its own, and the decks, the taxes and the corners have a sign. */
export const paintingOf = (tile: Tile): string => PAINTINGS[tile.index]!;

/** The picture file of a painting. */
export function paintingFile(name: string): string {
  const url = FILES.get(name);
  if (!url) throw new Error(`Crownmere has no painting called ${name}`);
  return url;
}

export const PAINTING_FILES: readonly string[] = [...FILES.values()];
