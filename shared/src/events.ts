/**
 * Typed Socket.IO events shared by server and client, so both sides agree on
 * every message name and payload.
 */
import type { GameState } from "./types.js";

export interface ServerToClientEvents {
  "room:state": (state: GameState) => void;
  "error": (message: string) => void;
  "pong": (serverTime: number) => void;
}

export interface ClientToServerEvents {
  "ping": () => void;
}
