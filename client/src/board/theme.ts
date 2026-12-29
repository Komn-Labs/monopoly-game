import { HOTEL, LAND_ON_START_BONUS, PASS_START_BONUS, counted, moneyIn, type PropertyState, type ThemeWords, type Tile } from "@game/shared";

/** Short text under the name: the price, or what the tile does. */
export function tileCaption(tile: Tile, words: ThemeWords): string | null {
  const money = (amount: number) => moneyIn(words, amount);
  switch (tile.type) {
    case "property":
    case "station":
    case "utility":
      return money(tile.price);
    case "tax":
      return tile.percent !== undefined ? `${money(tile.amount)} or ${tile.percent}%` : `Pay ${money(tile.amount)}`;
    case "start":
      return `Pass ${money(PASS_START_BONUS)} · Land ${money(LAND_ON_START_BONUS)}`;
    case "goToJail":
      return `Straight to ${words.jail.place}`;
    default:
      return null;
  }
}

/** What stands on an owned tile, in words: "2 houses", "a hotel", "mortgaged"; null for nothing. */
export function propertyStatus(property: PropertyState | undefined, words: ThemeWords): string | null {
  if (!property) return null;
  if (property.mortgaged) return "mortgaged";
  if (property.buildings >= HOTEL) return words.hotel.a;
  if (property.buildings > 0) return counted(property.buildings, words.house);
  return null;
}
