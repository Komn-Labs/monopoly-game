import { HOTEL, LAND_ON_START_BONUS, PASS_START_BONUS, type ColorGroup, type PropertyState, type Tile } from "@game/shared";

export const GROUP_COLORS: Record<ColorGroup, string> = {
  brown: "#9a6538",
  lightBlue: "#7cc8f2",
  pink: "#e26fb3",
  orange: "#f49a2e",
  red: "#e5383b",
  yellow: "#f3d02c",
  green: "#2ea45a",
  darkBlue: "#3156c9",
};

export function tileIcon(tile: Tile): string | null {
  switch (tile.type) {
    case "start":
      return "➜";
    case "jail":
      return "⛓️"; // The board draws a barred cell instead (board/Tile.tsx); this is for text.
    case "holiday":
      return "🏖️";
    case "goToJail":
      return "🚓"; // The board draws a robber instead (RobberIcon); this is for text.
    case "station":
      return "🚆";
    case "utility":
      return tile.kind === "power" ? "⚡" : "💧";
    case "tax":
      return tile.percent !== undefined ? "🧾" : "💎";
    case "chance":
      return "❓";
    case "chest":
      return "🎁";
    case "property":
      return null;
  }
}

/** Short text under the name: the price, or what the tile does. */
export function tileCaption(tile: Tile): string | null {
  switch (tile.type) {
    case "property":
    case "station":
    case "utility":
      return `$${tile.price}`;
    case "tax":
      return tile.percent !== undefined ? `$${tile.amount} or ${tile.percent}%` : `Pay $${tile.amount}`;
    case "start":
      return `Pass $${PASS_START_BONUS} · Land $${LAND_ON_START_BONUS}`;
    case "goToJail":
      return "Straight to jail";
    default:
      return null;
  }
}

/** What stands on an owned tile, in words: "2 houses", "a hotel", "mortgaged"; null for nothing. */
export function propertyStatus(property: PropertyState | undefined): string | null {
  if (!property) return null;
  if (property.mortgaged) return "mortgaged";
  if (property.buildings >= HOTEL) return "a hotel";
  if (property.buildings > 0) return `${property.buildings} house${property.buildings === 1 ? "" : "s"}`;
  return null;
}
