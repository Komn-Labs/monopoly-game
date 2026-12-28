/**
 * What the end screen shows, as pure functions. Places, values and chances are
 * the engine's; this only arranges and words them.
 */
import { HOTEL, finalPlaces, ownedTiles, tileName, totalValue, type GameState, type PlayerId } from "@game/shared";
import { balance } from "../panels/playerSummary.js";

export interface PlaceRow {
  place: string;
  playerId: PlayerId;
  name: string;
  color: string;
  winner: boolean;
}

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th"];

/** Whether the game ended at its turn limit: the richest won, with others still in the game. */
export function endedAtTurnLimit(state: GameState): boolean {
  return state.status === "finished" && state.players.filter((p) => !p.bankrupt).length > 1 && !endedByBotsAlone(state);
}

/** Whether the game ended because only computer players were left (the last person went out): the richest won. */
export function endedByBotsAlone(state: GameState): boolean {
  const left = state.players.filter((p) => !p.bankrupt);
  return state.status === "finished" && left.length > 1 && left.every((p) => p.bot);
}

/** Everyone from 1st to last; empty until the game is over. */
export function placeRows(state: GameState): PlaceRow[] {
  return (finalPlaces(state) ?? []).map((playerId, i) => {
    const player = state.players.find((p) => p.id === playerId)!;
    return { place: ORDINALS[i] ?? `${i + 1}th`, playerId, name: player.name, color: player.color, winner: i === 0 };
  });
}

/**
 * The rows of the money and property table: everyone in place order, with what
 * they hold, or null for a player who went bankrupt. After the turn limit the
 * players still in hold something too; after a win by the last player left
 * only the winner does.
 */
export function moneyRows(state: GameState): Array<PlaceRow & { held: Holdings | null }> {
  return placeRows(state).map((row) => ({
    ...row,
    held: state.players.find((p) => p.id === row.playerId)!.bankrupt ? null : holdings(state, row.playerId),
  }));
}

export interface HeldTile {
  index: number;
  name: string;
  /** 0–4 houses, 5 a hotel. */
  buildings: number;
  mortgaged: boolean;
}

export interface Holdings {
  /** Below 0 for a player who still owes. */
  cash: number;
  tiles: HeldTile[];
  houses: number;
  hotels: number;
  total: number;
}

/** A player's money and property now. */
export function holdings(state: GameState, playerId: PlayerId): Holdings {
  const player = state.players.find((p) => p.id === playerId)!;
  const tiles = ownedTiles(state, playerId).map((index) => ({
    index,
    name: tileName(state, index),
    buildings: state.properties[index]!.buildings,
    mortgaged: state.properties[index]!.mortgaged,
  }));
  return {
    cash: balance(state, player),
    tiles,
    houses: tiles.reduce((sum, t) => sum + (t.buildings < HOTEL ? t.buildings : 0), 0),
    hotels: tiles.filter((t) => t.buildings === HOTEL).length,
    total: totalValue(state, playerId),
  };
}

export interface ChanceLine {
  playerId: PlayerId;
  name: string;
  color: string;
  /** SVG dash pattern, so lines don't differ by colour alone ("" is solid). */
  dash: string;
  /** One value per history point, ending where a bankrupt player's line drops to 0. */
  chances: number[];
}

const DASHES = ["", "8 4", "2 4", "12 4 2 4", "5 3", "1 3"];

/** One line per player, in turn order. */
export function chanceLines(state: GameState): ChanceLine[] {
  return state.players.map((player, i) => {
    let chances = state.history.map((point) => point.chances[i] ?? 0);
    if (player.bankrupt) {
      let last = chances.length - 1;
      while (last >= 0 && chances[last] === 0) last--;
      // One point past the last chance they had: the drop to 0.
      chances = chances.slice(0, Math.min(last + 2, chances.length));
    }
    return { playerId: player.id, name: player.name, color: player.color, dash: DASHES[i % DASHES.length]!, chances };
  });
}

export const percent = (chance: number): string => `${Math.round(chance * 100)}%`;

/** The history point whose turn is closest to `turn` (the later one when two share it). */
export function nearestPoint(state: GameState, turn: number): number {
  let best = 0;
  state.history.forEach((point, i) => {
    if (Math.abs(point.turn - turn) <= Math.abs(state.history[best]!.turn - turn)) best = i;
  });
  return best;
}

/**
 * Which row each name goes on, so names at the ends of the lines don't cover
 * each other. A name takes the space from `x - width` to `x`; row 0 is the
 * lowest.
 */
export function labelRows(ends: readonly { x: number; width: number }[]): number[] {
  const rows: { from: number; to: number }[][] = [];
  return ends.map(({ x, width }) => {
    const span = { from: x - width, to: x };
    let row = 0;
    while (rows[row]?.some((other) => span.from < other.to && other.from < span.to)) row++;
    (rows[row] ??= []).push(span);
    return row;
  });
}
