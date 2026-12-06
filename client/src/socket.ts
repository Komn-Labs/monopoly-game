import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@game/shared";

/** One shared connection to the game server (same origin; Vite proxies it in dev). */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();
