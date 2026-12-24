import { useEffect, useState } from "react";
import { DEV_VERSION, SOCKET_PATH } from "@game/shared";
import { APP_SERVER } from "./app/packaged.js";
import { Connection } from "./connection.js";

// Set by `vite build` (vite.config.ts); the dev server has none.
declare const __GAME_VERSION__: string | undefined;

/** This page's game version: a server with other rules refuses it, and the page asks to reload. */
export const GAME_VERSION = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

/** The server is at the page's own address (SPEC.md Part 2, D), or in the app the one built into it; in development Vite passes the connection on to it. */
function openSocket(): WebSocket {
  const url = new URL(`${SOCKET_PATH}?version=${encodeURIComponent(GAME_VERSION)}`, APP_SERVER ?? window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return new WebSocket(url);
}

/** One shared connection to the game server, open as soon as the page loads. */
export const socket = new Connection({ open: openSocket });
// Tests load this file without a page to connect from.
if (typeof window !== "undefined" && import.meta.env.MODE !== "test") {
  socket.connect();
  window.addEventListener("offline", () => socket.networkLost());
  window.addEventListener("online", () => socket.connect());
}

/** Tries the server at once ("Try again"), without waiting for the next try. */
export function retryNow(): void {
  socket.connect();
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
