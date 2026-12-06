/** Read-only helpers for looking things up in a game state. */
import type { GameState, Player, PlayerId, PropertyState } from "./types.js";

/** The player whose turn it is. */
export function getCurrentPlayer(state: GameState): Player {
  const player = state.players[state.currentPlayerIndex];
  if (!player) throw new Error(`No player at turn index ${state.currentPlayerIndex}`);
  return player;
}

export function getPlayer(state: GameState, id: PlayerId): Player | undefined {
  return state.players.find((p) => p.id === id);
}

/** Ownership, buildings and mortgage of a tile; undefined for tiles that can't be owned. */
export function getProperty(state: GameState, tileIndex: number): PropertyState | undefined {
  return state.properties[tileIndex];
}

/** Players still in the game. */
export function activePlayers(state: GameState): Player[] {
  return state.players.filter((p) => !p.bankrupt);
}

/** Tile indexes owned by a player, in board order. */
export function ownedTiles(state: GameState, playerId: PlayerId): number[] {
  return Object.entries(state.properties)
    .filter(([, property]) => property.owner === playerId)
    .map(([index]) => Number(index))
    .sort((a, b) => a - b);
}
