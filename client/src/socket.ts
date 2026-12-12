import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { DEV_VERSION, type ClientToServerEvents, type ConnectAuth, type ServerToClientEvents } from "@game/shared";
import { serverOrigin } from "./serverAddress.js";

// Set by `vite build` (vite.config.ts); the dev server has none.
declare const __GAME_VERSION__: string | undefined;

/** This page's game version: a server with other rules refuses it, and the page asks to reload. */
export const GAME_VERSION = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

const auth: ConnectAuth = { version: GAME_VERSION };

/** Where the server is: the build setting `VITE_GAME_SERVER_URL`, or this page's own address (proxied in dev). */
const server = serverOrigin(import.meta.env.VITE_GAME_SERVER_URL);

/**
 * One shared connection to the game server. It opens as the page loads, so a
 * sleeping server (Render's free plan) starts waking while the player is still
 * typing their name (SPEC.md Part 2, D).
 */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = server ? io(server, { auth }) : io({ auth });

/**
 * Tries the server at once ("Try again"). `connect()` alone does nothing while
 * Socket.IO is waiting between its own tries, so that wait is ended first.
 */
export function retryNow(target: Pick<Socket, "connected" | "connect" | "disconnect"> = socket): void {
  if (!target.connected) target.disconnect().connect();
}

/** Whether the socket is connected to the server, updated as it connects and drops. */
export function useServerConnected(): boolean {
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    // The socket may have connected before these listeners were added.
    setConnected(socket.connected);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, []);
  return connected;
}
