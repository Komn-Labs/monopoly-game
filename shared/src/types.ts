/**
 * Core game types. The engine (Section 1) will fill these out as rules are added.
 */
import type { GameSettings } from "./config.js";

export type PlayerId = string;
export type RoomId = string;

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  cash: number;
  /** Index of the board tile the player is on (0 = start). */
  position: number;
  inJail: boolean;
  bankrupt: boolean;
}

export type GamePhase = "lobby" | "playing" | "finished";

export interface GameState {
  roomId: RoomId;
  phase: GamePhase;
  settings: GameSettings;
  players: Player[];
  /** Index into `players` of whoever's turn it is. */
  currentPlayer: number;
  hostId: PlayerId;
}
