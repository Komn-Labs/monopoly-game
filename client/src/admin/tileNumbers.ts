/** What the page Board says of a tile, from the sums of the games. Pure. */
import { BOARD, isOwnable, type Tile } from "@game/shared";
import { TILE_NUMBERS, type BoardAnswer, type TileNumber } from "../../../server/src/adminApi.js";

type Sums = Record<TileNumber, number>;
export interface Measure {
  name: string;
  /** What the number is: "per 100 turns". */
  unit: string;
  /** Null: nothing to divide by, or not a thing of this tile. */
  of: (sums: Sums, all: BoardAnswer, tile: Tile) => number | null;
  digits: number;
  before?: "$";
  after?: "%";
  /** Only a tile with a colour can have it. */
  coloured?: true;
}

const share = (part: number, whole: number, times = 1): number | null => (whole > 0 ? (part / whole) * times : null);

/** In the order they are picked from; the first is shown first. */
export const MEASURES = {
  landed: { name: "Landings", unit: "per 100 turns", of: (sums, { turns }) => share(sums.landed, turns, 100), digits: 1 },
  rent: { name: "Rent collected", unit: "a game", of: (sums, { games }) => share(sums.rent, games), digits: 0, before: "$" },
  visit: { name: "Rent for one visit", unit: "on average", of: (sums) => share(sums.rent, sums.visits), digits: 0, before: "$" },
  back: { name: "Earns back", unit: "rent for each $1 spent on it", of: (sums) => share(sums.rent, sums.spent), digits: 2, before: "$" },
  bought: { name: "Bought when landed on", unit: "of the times it was for sale", of: (sums) => share(sums.bought, sums.offered, 100), digits: 0, after: "%" },
  bid: { name: "Price at auction", unit: "of its normal price", of: (sums, _all, tile) => (isOwnable(tile) ? share(sums.bids / tile.price, sums.sold, 100) : null), digits: 0, after: "%" },
  built: { name: "Houses and hotels", unit: "built a game", of: (sums, { games }) => share(sums.built, games), digits: 1, coloured: true },
  mortgaged: { name: "Mortgaged", unit: "times a game", of: (sums, { games }) => share(sums.mortgaged, games), digits: 2 },
  knockedOut: { name: "Knocked a player out", unit: "times in 100 games", of: (sums, { games }) => share(sums.knockedOut, games, 100), digits: 0 },
} satisfies Record<string, Measure>;
export type MeasureName = keyof typeof MEASURES;
export const MEASURE_NAMES = Object.keys(MEASURES) as MeasureName[];

/** Whether the measure says something of the tile at all: nobody buys Jail. */
export function fits(name: MeasureName, tile: Tile): boolean {
  if (name === "landed") return true;
  return isOwnable(tile) && (!(MEASURES[name] as Measure).coloured || tile.type === "property");
}

export function measured(name: MeasureName, answer: BoardAnswer, index: number): number | null {
  const tile = BOARD[index]!;
  if (!fits(name, tile)) return null;
  const numbers = answer.tiles[index]!;
  return MEASURES[name].of(Object.fromEntries(TILE_NUMBERS.map((what, i) => [what, numbers[i] ?? 0])) as Sums, answer, tile);
}

/** "$1.25", "82%"; "–": not known. */
export function said(name: MeasureName, value: number | null): string {
  if (value === null) return "–";
  const { digits, before = "", after = "" } = MEASURES[name] as Measure;
  return `${before}${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${after}`;
}

/** How strong each tile's colour is, 0 to 4, from the least of the board to the most; null: it has no number. */
export function shades(values: Array<number | null>): Array<number | null> {
  const known = values.filter((value) => value !== null);
  const [least, most] = [Math.min(...known), Math.max(...known)];
  return values.map((value) => (value === null ? null : most === least ? 0 : Math.min(4, Math.floor(((value - least) / (most - least)) * 5))));
}

/** How many of the 36 throws of two dice make each total, 2 to 12. */
const WAYS = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1] as const;
/** What fair dice would have given for as many throws. */
export const fairDice = (dice: number[]): number[] => {
  const thrown = dice.reduce((sum, count) => sum + count, 0);
  return WAYS.map((ways) => (thrown * ways) / 36);
};
/** So many throws before the dice are judged: each total is then expected at least five times, as the test asks. */
export const THROWS_NEEDED = 180;
/** Pearson's test, 10 degrees of freedom: fair dice go past this once in a hundred times. */
const ONE_IN_HUNDRED = 23.21;
export function diceWords(dice: number[]): string {
  const thrown = dice.reduce((sum, count) => sum + count, 0);
  const fair = fairDice(dice);
  if (thrown < THROWS_NEEDED) return "Too few throws to say whether they are fair.";
  const off = dice.reduce((sum, count, i) => sum + (count - fair[i]!) ** 2 / fair[i]!, 0);
  return off <= ONE_IN_HUNDRED ? "As fair dice fall: the differences are chance." : "Further from fair dice than chance goes once in a hundred times. If it stays so, look into it.";
}
