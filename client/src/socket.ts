import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { DEV_VERSION, type ClientToServerEvents, type ConnectAuth, type ServerToClientEvents } from "@game/shared";

// Set by `vite build` (vite.config.ts); the dev server has none.
declare const __GAME_VERSION__: string | undefined;

/** This page's game version: a server with other rules refuses it, and the page asks to reload. */
export const GAME_VERSION = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

const auth: ConnectAuth = { version: GAME_VERSION };

/** One shared connection to the game server (same origin; Vite proxies it in dev). */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({ auth });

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
