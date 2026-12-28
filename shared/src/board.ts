/**
 * The 40 board tiles, in play order starting from Start.
 *
 * What a tile is called comes from the game's theme (`tileName` in words.ts), so
 * a tile here has no name: the comments give Model city's. Keep the order, types
 * and prices consistent (the tests check the structure).
 */
import { CITY_WORDS } from "./themes/city.js";

export type ColorGroup =
  | "brown"
  | "lightBlue"
  | "pink"
  | "orange"
  | "red"
  | "yellow"
  | "green"
  | "darkBlue";

/** Rent with 0, 1, 2, 3, 4 houses, then with a hotel. */
export type RentTable = readonly [number, number, number, number, number, number];

/** A tile's building count for a hotel (0–4 are houses). A hotel replaces 4 houses. */
export const HOTEL = 5;

interface TileBase {
  index: number;
}

export interface PropertyTile extends TileBase {
  type: "property";
  group: ColorGroup;
  price: number;
  houseCost: number;
  rent: RentTable;
}

export interface StationTile extends TileBase {
  type: "station";
  price: number;
}

export interface UtilityTile extends TileBase {
  type: "utility";
  kind: "power" | "water";
  price: number;
}

export interface TaxTile extends TileBase {
  type: "tax";
  /** The flat amount. */
  amount: number;
  /** When set, the player chooses: pay `amount`, or this percent of their income this round. */
  percent?: number;
}

export interface CardTile extends TileBase {
  /** "chance" draws from the Surprise deck, "chest" from the Treasure deck. */
  type: "chance" | "chest";
}

export interface CornerTile extends TileBase {
  type: "start" | "jail" | "holiday" | "goToJail";
}

export type Tile =
  | PropertyTile
  | StationTile
  | UtilityTile
  | TaxTile
  | CardTile
  | CornerTile;

export type TileType = Tile["type"];

/** Tiles a player can own. */
export type OwnableTile = PropertyTile | StationTile | UtilityTile;

export function isOwnable(tile: Tile): tile is OwnableTile {
  return tile.type === "property" || tile.type === "station" || tile.type === "utility";
}

export const BOARD_SIZE = 40;
/** Collected for passing Start. */
export const PASS_START_BONUS = 200;
/** Collected instead of `PASS_START_BONUS` for landing exactly on Start. */
export const LAND_ON_START_BONUS = 300;

type WithoutIndex<T> = T extends unknown ? Omit<T, "index"> : never;

const property = (
  group: ColorGroup,
  price: number,
  houseCost: number,
  rent: RentTable,
): WithoutIndex<PropertyTile> => ({ type: "property", group, price, houseCost, rent });

const station: WithoutIndex<StationTile> = { type: "station", price: 200 };
const surprise: WithoutIndex<CardTile> = { type: "chance" };
const treasure: WithoutIndex<CardTile> = { type: "chest" };

const TILES: WithoutIndex<Tile>[] = [
  // Bottom row (right to left)
  { type: "start" }, // Start
  property("brown", 60, 50, [2, 10, 30, 90, 160, 250]), // Mudbrook
  treasure,
  property("brown", 70, 50, [4, 20, 60, 180, 320, 450]), // Clayton Row
  { type: "tax", amount: 200, percent: 10 }, // Income Tax
  station, // North Station
  property("lightBlue", 100, 50, [6, 30, 90, 270, 400, 550]), // Seabreeze
  surprise,
  property("lightBlue", 110, 50, [7, 35, 95, 285, 425, 575]), // Coral Bay
  property("lightBlue", 120, 50, [8, 40, 100, 300, 450, 600]), // Lagoon Street
  { type: "jail" }, // Jail

  // Left column (bottom to top)
  property("pink", 140, 100, [10, 50, 150, 450, 625, 750]), // Rosewood
  { type: "utility", kind: "power", price: 150 }, // Power Company
  property("pink", 150, 100, [11, 55, 165, 475, 660, 825]), // Blossom Avenue
  property("pink", 160, 100, [12, 60, 180, 500, 700, 900]), // Petal Park
  station, // East Station
  property("orange", 180, 100, [14, 70, 200, 550, 750, 950]), // Amber Hill
  treasure,
  property("orange", 190, 100, [15, 75, 210, 575, 775, 975]), // Sunset Boulevard
  property("orange", 200, 100, [16, 80, 220, 600, 800, 1000]), // Citrus Court
  { type: "holiday" }, // Holiday

  // Top row (left to right)
  property("red", 220, 150, [18, 90, 250, 700, 875, 1050]), // Ember Road
  surprise,
  property("red", 230, 150, [19, 95, 275, 725, 900, 1075]), // Scarlet Square
  property("red", 240, 150, [20, 100, 300, 750, 925, 1100]), // Ruby Lane
  station, // South Station
  property("yellow", 260, 150, [22, 110, 330, 800, 975, 1150]), // Goldfield
  property("yellow", 270, 150, [23, 115, 345, 825, 1000, 1175]), // Honey Way
  { type: "utility", kind: "water", price: 150 }, // Water Works
  property("yellow", 280, 150, [24, 120, 360, 850, 1025, 1200]), // Sunbeam Avenue
  { type: "goToJail" }, // Go to Jail

  // Right column (top to bottom)
  property("green", 300, 200, [26, 130, 390, 900, 1100, 1275]), // Evergreen
  property("green", 310, 200, [27, 140, 420, 950, 1150, 1340]), // Fern Gully
  treasure,
  property("green", 320, 200, [28, 150, 450, 1000, 1200, 1400]), // Jade Plaza
  station, // West Station
  surprise,
  property("darkBlue", 350, 200, [35, 175, 500, 1100, 1300, 1500]), // Sapphire Bay
  { type: "tax", amount: 100 }, // Luxury Tax
  property("darkBlue", 400, 200, [50, 200, 600, 1400, 1700, 2000]), // Royal Heights
];

export const BOARD: readonly Tile[] = TILES.map((tile, index) => ({ ...tile, index }) as Tile);

export const START_INDEX = 0;
export const HOLIDAY_INDEX = BOARD.findIndex((tile) => tile.type === "holiday");
/** Where players are put when sent to jail. */
export const JAIL_INDEX = BOARD.findIndex((tile) => tile.type === "jail");

/** Index of the tile with this name in Model city, for our own code and tests: "North Station" is easier to read than 5. Throws if there is none (e.g. after a rename). */
export function tileNamed(name: string): number {
  const index = CITY_WORDS.tiles.indexOf(name);
  if (index < 0) throw new Error(`No tile is named "${name}"`);
  return index;
}

/** Tile indexes of every property in a colour group. */
export function groupTiles(group: ColorGroup): number[] {
  return BOARD.filter((tile) => tile.type === "property" && tile.group === group).map((tile) => tile.index);
}

/** Rent for landing on a station, by how many stations the owner has (1–4). */
export const STATION_RENT = [25, 50, 100, 200] as const;

/** Utility rent is the dice total times this, by how many utilities the owner has (1–2). */
export const UTILITY_MULTIPLIER = [4, 10] as const;

/** What selling one house or a hotel back to the bank pays: half the house cost (rounded down). */
export function buildingSaleValue(tile: PropertyTile): number {
  return Math.floor(tile.houseCost / 2);
}

/** What mortgaging a tile pays its owner: half its price (rounded down). */
export function mortgageValue(tile: OwnableTile): number {
  return Math.floor(tile.price / 2);
}

/** What paying off a tile's mortgage costs: 55% of its price (rounded up), e.g. $33 for a $60 tile. */
export function unmortgageCost(tile: OwnableTile): number {
  return Math.ceil((tile.price * 55) / 100);
}
