/** Mortgaging tiles to the bank for cash, and paying the mortgages off. */
import type { GameEvent } from "../actions.js";
import { BOARD, groupTiles, isOwnable, mortgageValue, unmortgageCost, type OwnableTile } from "../board.js";
import type { GameState, Player } from "../types.js";
import { formatMoney, tileName, wordsOf } from "../words.js";
import { transfer } from "./money.js";

/** "A", "A and B", "A, B and C". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The tile if `player` owns it, or why not. */
function ownTile(state: GameState, player: Player, tileIndex: number): OwnableTile | string {
  const tile = BOARD[tileIndex];
  if (!tile || !isOwnable(tile)) {
    return `${tileName(state, tileIndex, "That tile")} can't be mortgaged: only properties, stations and utilities can`;
  }
  if (state.properties[tileIndex]?.owner !== player.id) return `You don't own ${tileName(state, tileIndex)}`;
  return tile;
}

/** Why `player` can't mortgage `tileIndex` now, or null if they can. */
export function checkMortgage(state: GameState, player: Player, tileIndex: number): string | null {
  const tile = ownTile(state, player, tileIndex);
  if (typeof tile === "string") return tile;
  if (state.properties[tileIndex]!.mortgaged) return `${tileName(state, tileIndex)} is already mortgaged`;

  // A colour set with buildings can't have a mortgage: sell them all first.
  if (tile.type === "property") {
    const built = groupTiles(tile.group).filter((index) => (state.properties[index]?.buildings ?? 0) > 0);
    if (built.length > 0) {
      const names = listNames(built.map((index) => tileName(state, index)));
      return `Sell the ${wordsOf(state).house.many} on ${names} first: a set with buildings can't be mortgaged`;
    }
  }
  return null;
}

/** Mortgage `tileIndex`: the bank pays half its price. Call only after `checkMortgage` passes. */
export function mortgage(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const tile = BOARD[tileIndex] as OwnableTile;
  const amount = mortgageValue(tile);
  draft.properties[tileIndex]!.mortgaged = true;
  return [
    { type: "mortgaged", playerId: player.id, tileIndex, amount },
    ...transfer(draft, "bank", player.id, amount, "mortgage", tileIndex),
  ];
}

/** Why `player` can't pay off the mortgage on `tileIndex` now, or null if they can. */
export function checkUnmortgage(state: GameState, player: Player, tileIndex: number): string | null {
  const tile = ownTile(state, player, tileIndex);
  if (typeof tile === "string") return tile;
  if (!state.properties[tileIndex]!.mortgaged) return `${tileName(state, tileIndex)} isn't mortgaged`;
  const cost = unmortgageCost(tile);
  if (player.cash < cost) return `You need ${formatMoney(cost, state)} to unmortgage ${tileName(state, tileIndex)} and you have ${formatMoney(player.cash, state)}`;
  return null;
}

/** Pay off the mortgage on `tileIndex`: 55% of its price. Call only after `checkUnmortgage` passes. */
export function unmortgage(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  const tile = BOARD[tileIndex] as OwnableTile;
  const cost = unmortgageCost(tile);
  draft.properties[tileIndex]!.mortgaged = false;
  return [
    { type: "unmortgaged", playerId: player.id, tileIndex, cost },
    ...transfer(draft, player.id, "bank", cost, "unmortgage", tileIndex),
  ];
}
