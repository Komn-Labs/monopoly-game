/**
 * The facts printed on a tile card (rent table, house cost), from the board
 * data and the game settings. Pure, so it can be tested.
 */
import { STATION_RENT, UTILITY_MULTIPLIER, type GameSettings, type OwnableTile } from "@game/shared";
import { formatMoney } from "../game/format.js";

export interface InfoRow {
  label: string;
  value: string;
}

const HOUSE_LABELS = ["With 1 house", "With 2 houses", "With 3 houses", "With 4 houses", "With a hotel"];
const COUNT_WORDS = ["1", "2", "3", "4"];

/** What landing on the tile costs, row by row. */
export function rentRows(tile: OwnableTile, settings: GameSettings): InfoRow[] {
  switch (tile.type) {
    case "property": {
      const [base, ...withBuildings] = tile.rent;
      return [
        { label: "Rent", value: formatMoney(base) },
        ...(settings.doubleRentOnFullSet ? [{ label: "With the whole colour set", value: formatMoney(base * 2) }] : []),
        ...withBuildings.map((amount, i) => ({ label: HOUSE_LABELS[i] ?? `With ${i + 1} buildings`, value: formatMoney(amount) })),
      ];
    }
    case "station":
      return STATION_RENT.map((amount, i) => ({
        label: i === 0 ? "1 station owned" : `${COUNT_WORDS[i] ?? i + 1} stations owned`,
        value: formatMoney(amount),
      }));
    case "utility":
      return UTILITY_MULTIPLIER.map((multiplier, i) => ({
        label: i === 0 ? "1 utility owned" : "Both utilities owned",
        value: `${multiplier} × dice total`,
      }));
  }
}

/** A line under the rent table, or null. */
export function tileFootnote(tile: OwnableTile): string | null {
  return tile.type === "property" ? `Houses and hotels cost ${formatMoney(tile.houseCost)} each` : null;
}
