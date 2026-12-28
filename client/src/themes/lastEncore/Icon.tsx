import type { Tile } from "@game/shared";
import { ICONS } from "./icons.js";

/** Which icon a tile wears: every place, station and utility has its own, by its number on the board. */
export function iconName(tile: Tile): string {
  if (tile.type === "tax") return tile.percent !== undefined ? "income" : "luxury";
  return String(tile.index) in ICONS ? String(tile.index) : tile.type;
}

/** One of the theme's icons, in the colour of the text around it. */
export function EncoreIcon({ name, className }: { name: string; className?: string }) {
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
