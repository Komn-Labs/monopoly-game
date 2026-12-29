/**
 * Which page the address asks for (step 7.1). Pure, so it is tested without a
 * page; `useRoute` and `goTo` below connect it to the browser's address.
 *
 *   /            the home page (7.2): name, quick play, create a room, join or
 *                watch with a code, and the list of public rooms
 *   /local       the one-screen game (`?seed=…` replays one); `/?seed=…` still
 *                opens it, for links made before the home page existed
 *   /room/ABCD   a room: the invite link the waiting room shares (7.5);
 *                opening it brings the player back to their seat, or to the
 *                invite page, which asks for a nickname and joins (or watches)
 *
 *   /privacy     the privacy policy, and
 *   /terms       the terms of use: only something to read, with no server
 *   /admin       the pages of the people who run the game (docs/ADMIN.md), such
 *                as /admin/visitors, or /admin/live/ABCD for one room; no page links to them, and they ask for a key
 *
 * Anything else is the home page. No router library: a few pages need none.
 */
import { useEffect, useState } from "react";
import { whenBackSettled } from "./game/useBackToClose.js";

export type Route = { page: "home" } | { page: "local" } | { page: "room"; code: string } | { page: "privacy" } | { page: "terms" } | { page: "admin"; view: string; room?: string };

/** The part of a room code the address may hold: letters only, as long as the server makes them (4 or 6) with room to spare. */
const CODE_IN_ADDRESS = /^[A-Za-z]{4,8}$/;

/** The room code as the server knows it: capital letters. */
export const normalizeCode = (code: string): string => code.trim().toUpperCase();

/** A room code from what was typed or pasted: spaces and marks don't matter, and a whole invite link gives its room's code. */
export function readRoomCode(text: string): string {
  const inLink = /\/room\/([A-Za-z]+)/.exec(text)?.[1];
  return (inLink ?? text).replace(/[^A-Za-z]/g, "").slice(0, 8).toUpperCase();
}

/** The address of a room: the link to share is this on the page's own address. */
export const roomPath = (code: string): string => `/room/${normalizeCode(code)}`;

/** The invite link to share: the room's address on this page's own origin, e.g. "https://example.com/room/KXBWQZ". */
export const inviteLink = (origin: string, code: string): string => `${origin}${roomPath(code)}`;

/** The addresses that are always the same. */
export const HOME = "/";
export const LOCAL = "/local";
export const PRIVACY = "/privacy";
export const TERMS = "/terms";
export const ADMIN = "/admin";

/** Reads the address (`window.location.pathname` and `.search`). */
export function parseRoute(pathname: string, search: string): Route {
  const match = /^\/room\/([^/]+)\/?$/.exec(pathname);
  if (match && CODE_IN_ADDRESS.test(match[1]!)) return { page: "room", code: normalizeCode(match[1]!) };
  if (pathname === LOCAL || pathname === `${LOCAL}/` || (pathname === HOME && new URLSearchParams(search).has("seed"))) {
    return { page: "local" };
  }
  if (pathname === PRIVACY || pathname === `${PRIVACY}/`) return { page: "privacy" };
  if (pathname === TERMS || pathname === `${TERMS}/`) return { page: "terms" };
  const opened = /^\/admin\/live\/([^/]+)\/?$/.exec(pathname);
  if (opened && CODE_IN_ADDRESS.test(opened[1]!)) return { page: "admin", view: "live", room: normalizeCode(opened[1]!) };
  const admin = /^\/admin(?:\/([a-z]*))?\/?$/.exec(pathname);
  // Which one: the admin page knows its own (admin/pages.ts).
  if (admin) return { page: "admin", view: admin[1] ?? "" };
  return { page: "home" };
}

/**
 * Changes the address without loading the page. `replace` swaps the current
 * entry instead of adding one: used when the address only follows the seat.
 */
export function goTo(path: string, { replace = false, state = null }: { replace?: boolean; state?: unknown } = {}): void {
  // A window that has just closed may still be taking its entry out of the history: this comes after it.
  whenBackSettled(() => {
    if (path === window.location.pathname + window.location.search) return;
    // Keeps what the entry holds: a window open on it (game/backStack.ts) still finds its entry.
    if (replace) window.history.replaceState(window.history.state, "", path);
    else window.history.pushState(state, "", path);
    // `pushState` and `replaceState` say nothing to the page: tell `useRoute`.
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

/**
 * A click on a link to another page of this app: go there without loading the
 * page, so it works with no internet (the page and its pictures are here
 * already). A click that means something else (a new tab, a new window) keeps
 * its usual meaning.
 */
export function followLink(
  event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; preventDefault: () => void },
  path: string,
  state: unknown = null,
): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goTo(path, { state });
}

/** How many pages to read (the policy, the terms) were opened one after the other from a page of the game; 0: this one was opened by itself. */
const readingDepth = (): number => {
  const state: unknown = window.history.state;
  const depth = typeof state === "object" && state !== null ? (state as { reading?: unknown }).reading : undefined;
  return typeof depth === "number" ? depth : 0;
};

/** A click on a link to a page to read: it remembers the way back to the page it was opened from. */
export function followToRead(event: Parameters<typeof followLink>[0], path: string): void {
  const { page } = parseRoute(window.location.pathname, window.location.search);
  const depth = readingDepth();
  const alone = (page === "privacy" || page === "terms") && depth === 0;
  followLink(event, path, alone ? null : { reading: depth + 1 });
}

/** Back from a page to read: to the page it was opened from (an invite, say), or home if it was opened by itself. */
export function doneReading(event: Parameters<typeof followLink>[0]): void {
  const depth = readingDepth();
  if (depth === 0) return followLink(event, HOME);
  event.preventDefault();
  window.history.go(-depth);
}

const readRoute = (): Route => parseRoute(window.location.pathname, window.location.search);

/** The current route; it changes with the Back and Forward buttons and with `goTo`. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const update = () =>
      setRoute((old) => {
        const next = readRoute();
        return JSON.stringify(old) === JSON.stringify(next) ? old : next;
      });
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return route;
}
