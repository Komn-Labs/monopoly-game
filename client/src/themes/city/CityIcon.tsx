import { WORDS, type Tile } from "@game/shared";
import { ICONS } from "./icons.js";

/** "Amber Hill" → amber-hill: the name of a place's own icon. These are Model city's icons, so its own names, whatever the game calls the tile. */
const placeName = (tile: Tile) => WORDS.city.tiles[tile.index]!.toLowerCase().replaceAll(" ", "-");

/** Which icon a tile wears: every place has its own landmark, and every station the same train. */
export function iconName(tile: Tile): string {
  switch (tile.type) {
    case "property":
      return placeName(tile);
    case "utility":
      return tile.kind;
    case "tax":
      return tile.percent !== undefined ? "income" : "luxury";
    case "chance":
      return "surprise";
    case "chest":
      return "treasure";
    case "goToJail":
      return "gotojail";
    default:
      return tile.type;
  }
}

/** One of the theme's icons, in the colour of the text around it. */
export function CityIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg
      className={`look-icon ${className ?? ""}`}
      data-icon={name}
      viewBox="0 0 48 48"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      // Our own drawings (icons.ts), never anything a player wrote.
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }}
    />
  );
}
