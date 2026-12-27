import { useEffect, useState } from "react";
import { DEV_VERSION, SOCKET_PATH } from "@game/shared";
import { APP_SERVER } from "./nativeApp/inApp.js";
import { Connection } from "./connection.js";
import { Counted, CountedTeller } from "./game/counted.js";
import { phoneNow, touchNow } from "./game/usePhoneLayout.js";
import { parseRoute } from "./route.js";
import { deviceName, firstPage, postCode } from "./visit.js";

// Set by `vite build` (vite.config.ts); the dev server has none.
declare const __GAME_VERSION__: string | undefined;

/** This page's game version: a server with other rules refuses it, and the page asks to reload. */
export const GAME_VERSION = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

/** The server is at the page's own address (SPEC.md Part 2, D), or in the app the one built into it; in development Vite passes the connection on to it. */
function openSocket(crashed = false): WebSocket {
  const url = new URL(SOCKET_PATH, APP_SERVER ?? window.location.href);
  url.searchParams.set("version", GAME_VERSION);
  url.searchParams.set("device", deviceName({ phone: phoneNow(), touch: touchNow() }));
  const route = parseRoute(window.location.pathname, window.location.search);
  url.searchParams.set("page", firstPage(route));
  const post = postCode(route, window.location.search);
  if (post) url.searchParams.set("ref", post);
  if (crashed) url.searchParams.set("crashed", "1");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return new WebSocket(url);
}

/**
 * The one shared connection to the game server. It stays closed until a page that plays online
 * wants it (`useServerConnection`): a game on one screen needs no server, so it opens no connection,
 * makes no tries when offline and prints no errors.
 */
export const socket = new Connection({ open: () => openSocket() });

/**
 * Who wants the connection now. The first to want it opens it, and when the last stops wanting it,
 * it closes, so pages share one connection and the one-screen game has none.
 */
export class Wanted {
  private count = 0;
  constructor(private readonly connection: Pick<Connection, "connect" | "disconnect">) {}

  /** Whether anyone wants the connection. */
  get any(): boolean {
    return this.count > 0;
  }

  /** Wants the connection until the returned function is called (once). */
  want(): () => void {
    if (++this.count === 1) this.connection.connect();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.count === 0) this.connection.disconnect();
    };
  }
}

export const wanted = new Wanted(socket);

/** Whether this player may be counted when they come back, and what is said of it to the server. */
export const counted = new Counted(browserStorage());
export const countedTeller = new CountedTeller(counted, socket, () => wanted.want());

/** This browser's storage; none only means that nothing is remembered. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export interface CrashTeller {
  /** Whether this page plays online. */
  online: () => boolean;
  open: () => Pick<WebSocket, "close" | "addEventListener">;
}

/**
 * Tells the server once that this page crashed, so that the admin page can count it: only that it did, and only from
 * a page that is online anyway. Over a connection of its own that ends at once, as the shared one may be what is broken.
 */
export class CrashNotice {
  private told = false;
  constructor(private readonly teller: CrashTeller) {}

  /** Said in a moment: a page that crashes as it opens hasn't yet asked for the connection. */
  readonly tell = (): void => {
    setTimeout(() => {
      if (this.told || !this.teller.online()) return;
      this.told = true;
      const line = this.teller.open();
      // The welcome: the server has counted it.
      line.addEventListener("message", () => line.close());
    });
  };
}

export const crashNotice = new CrashNotice({ online: () => wanted.any, open: () => openSocket(true) });

// Tests load this file without a page to connect from.
if (typeof window !== "undefined" && import.meta.env.MODE !== "test") {
  window.addEventListener("offline", () => socket.networkLost());
  // The internet is back, or the page is shown again (a phone woken, an app switched back to, a page
  // restored from the browser's memory): get the connection working now, if a page wants the server.
  const wake = () => {
    if (wanted.any && document.visibilityState === "visible") socket.wake();
  };
  window.addEventListener("online", wake);
  window.addEventListener("pageshow", wake);
  document.addEventListener("visibilitychange", wake);
}

/** Wants the server while `online`: on the pages that play online (home, invite, room). */
export function useServerConnection(online: boolean): void {
  useEffect(() => (online ? wanted.want() : undefined), [online]);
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
