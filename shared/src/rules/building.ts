/** Building houses and hotels on a whole colour set, and selling them back. */
import type { GameEvent } from "../actions.js";
import { BOARD, HOTEL, buildingSaleValue, groupTiles, type PropertyTile } from "../board.js";
import type { GameState, Player } from "../types.js";
import { transfer } from "./money.js";

/** "A", "A and B", "A, B and C". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const tileName = (index: number) => BOARD[index]?.name ?? `tile ${index}`;

/** Why `player` can't build on `tileIndex` now, or null if they can. */
export function checkBuild(state: GameState, player: Player, tileIndex: number): string | null {
  const tile = BOARD[tileIndex];
  const property = state.properties[tileIndex];
  if (tile?.type !== "property" || !property) {
    return `${tile?.name ?? "That tile"} can't have houses: only colour properties can`;
  }
  if (property.owner !== player.id) return `You don't own ${tile.name}`;

  const set = groupTiles(tile.group);
  const missing = set.filter((index) => state.properties[index]?.owner !== player.id);
  if (missing.length > 0) {
    return `To build on ${tile.name} you need its whole set: you don't own ${listNames(missing.map(tileName))}`;
  }
  const mortgaged = set.filter((index) => state.properties[index]?.mortgaged);
  if (mortgaged.length > 0) {
    return `You can't build on ${tile.name} while ${listNames(mortgaged.map(tileName))} ${mortgaged.length > 1 ? "are" : "is"} mortgaged`;
  }
  if (property.buildings >= HOTEL) return `${tile.name} already has a hotel`;

  // Even building: a tile may only go up when no tile in its set has fewer buildings.
  const fewest = Math.min(...set.map((index) => state.properties[index]!.buildings));
  if (property.buildings > fewest) {
    const behind = set.filter((index) => state.properties[index]!.buildings === fewest);
    return `Build on ${listNames(behind.map(tileName))} first: houses go up evenly across a set`;
  }
  if (player.cash < tile.houseCost) {
    return `You need $${tile.houseCost} to build on ${tile.name} and you have $${player.cash}`;
  }
  return null;
}

/**
 * Build one house on `tileIndex`, or a hotel in place of 4 houses. Call only
 * after `checkBuild` passes. Changes `draft` and `player` in place.
 */
export function build(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const tile = BOARD[tileIndex] as PropertyTile;
  const property = draft.properties[tileIndex]!;
  property.buildings += 1;
  return [
    { type: "built", playerId: player.id, tileIndex, buildings: property.buildings, cost: tile.houseCost },
    ...transfer(draft, player.id, "bank", tile.houseCost, "building", tileIndex),
  ];
}

/** Why `player` can't sell a building from `tileIndex` now, or null if they can. Any cash will do. */
export function checkSellBuilding(state: GameState, player: Player, tileIndex: number): string | null {
  const tile = BOARD[tileIndex];
  const property = state.properties[tileIndex];
  if (tile?.type !== "property" || !property) {
    return `${tile?.name ?? "That tile"} can't have houses: only colour properties can`;
  }
  if (property.owner !== player.id) return `You don't own ${tile.name}`;
  if (property.buildings === 0) return `${tile.name} has no houses to sell`;

  // Even selling: a tile may only come down when no tile in its set has more buildings.
  const set = groupTiles(tile.group);
  const most = Math.max(...set.map((index) => state.properties[index]!.buildings));
  if (property.buildings < most) {
    const ahead = set.filter((index) => state.properties[index]!.buildings === most);
    return `Sell from ${listNames(ahead.map(tileName))} first: houses come down evenly across a set`;
  }
  return null;
}

/**
 * Sell one house on `tileIndex` back to the bank for half the house cost; a
 * hotel goes back to 4 houses. Call only after `checkSellBuilding` passes.
 * Changes `draft` and `player` in place.
 */
export function sellBuilding(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const tile = BOARD[tileIndex] as PropertyTile;
  const property = draft.properties[tileIndex]!;
  const amount = buildingSaleValue(tile);
  property.buildings -= 1;
  return [
    { type: "soldBuilding", playerId: player.id, tileIndex, buildings: property.buildings, amount },
    ...transfer(draft, "bank", player.id, amount, "buildingSale", tileIndex),
  ];
}
