/**
 * The 40 board tiles, in play order starting from Start.
 *
 * Names are placeholders invented for this game: rename freely, but keep the
 * order, types and prices consistent (the tests check the structure).
 */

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
  name: string;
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
  name: string,
  group: ColorGroup,
  price: number,
  houseCost: number,
  rent: RentTable,
): WithoutIndex<PropertyTile> => ({ type: "property", name, group, price, houseCost, rent });

const station = (name: string): WithoutIndex<StationTile> => ({ type: "station", name, price: 200 });
const surprise: WithoutIndex<CardTile> = { type: "chance", name: "Surprise" };
const treasure: WithoutIndex<CardTile> = { type: "chest", name: "Treasure" };

const TILES: WithoutIndex<Tile>[] = [
  // Bottom row (right to left)
  { type: "start", name: "Start" },
  property("Mudbrook", "brown", 60, 50, [2, 10, 30, 90, 160, 250]),
  treasure,
  property("Clayton Row", "brown", 60, 50, [4, 20, 60, 180, 320, 450]),
  { type: "tax", name: "Income Tax", amount: 200, percent: 10 },
  station("North Station"),
  property("Seabreeze", "lightBlue", 100, 50, [6, 30, 90, 270, 400, 550]),
  surprise,
  property("Coral Bay", "lightBlue", 110, 50, [7, 35, 95, 285, 425, 575]),
  property("Lagoon Street", "lightBlue", 120, 50, [8, 40, 100, 300, 450, 600]),
  { type: "jail", name: "Jail" },

  // Left column (bottom to top)
  property("Rosewood", "pink", 140, 100, [10, 50, 150, 450, 625, 750]),
  { type: "utility", name: "Power Company", kind: "power", price: 150 },
  property("Blossom Avenue", "pink", 150, 100, [11, 55, 165, 475, 660, 825]),
  property("Petal Park", "pink", 160, 100, [12, 60, 180, 500, 700, 900]),
  station("East Station"),
  property("Amber Hill", "orange", 180, 100, [14, 70, 200, 550, 750, 950]),
  treasure,
  property("Sunset Boulevard", "orange", 190, 100, [15, 75, 210, 575, 775, 975]),
  property("Citrus Court", "orange", 200, 100, [16, 80, 220, 600, 800, 1000]),
  { type: "holiday", name: "Holiday" },

  // Top row (left to right)
  property("Ember Road", "red", 220, 150, [18, 90, 250, 700, 875, 1050]),
  surprise,
  property("Scarlet Square", "red", 230, 150, [19, 95, 275, 725, 900, 1075]),
  property("Ruby Lane", "red", 240, 150, [20, 100, 300, 750, 925, 1100]),
  station("South Station"),
  property("Goldfield", "yellow", 260, 150, [22, 110, 330, 800, 975, 1150]),
  property("Honey Way", "yellow", 270, 150, [23, 115, 345, 825, 1000, 1175]),
  { type: "utility", name: "Water Works", kind: "water", price: 150 },
  property("Sunbeam Avenue", "yellow", 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { type: "goToJail", name: "Go to Jail" },

  // Right column (top to bottom)
  property("Evergreen", "green", 300, 200, [26, 130, 390, 900, 1100, 1275]),
  property("Fern Gully", "green", 310, 200, [27, 140, 420, 950, 1150, 1340]),
  treasure,
  property("Jade Plaza", "green", 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  station("West Station"),
  surprise,
  property("Sapphire Bay", "darkBlue", 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { type: "tax", name: "Luxury Tax", amount: 100 },
  property("Royal Heights", "darkBlue", 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

export const BOARD: readonly Tile[] = TILES.map((tile, index) => ({ ...tile, index }) as Tile);

/** Where players are put when sent to jail. */
export const JAIL_INDEX = BOARD.findIndex((tile) => tile.type === "jail");

/** Index of the tile with this exact name. Throws if there is none (e.g. after a rename). */
export function tileNamed(name: string): number {
  const index = BOARD.findIndex((tile) => tile.name === name);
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
