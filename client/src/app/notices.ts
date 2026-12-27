/** How a notice of the server reads on the phone, and where a tap on it leads (13.9). Only the service worker uses it (worker.ts). */
import type { Notice } from "@game/shared";

export interface Shown {
  title: string;
  body: string;
  /** A newer one with the same tag takes the place of the one before. */
  tag: string;
  /** The page a tap opens. */
  path: string;
}

/** An old service worker may be sent a notice it doesn't know, or one that can't be read: it still calls the player back. */
const UNKNOWN: Shown = { title: "The game needs you", body: "Tap to go back to it.", tag: "game", path: "/" };

export function shownAs(notice: Notice | null): Shown {
  if (notice === null || typeof notice !== "object" || typeof notice.code !== "string") return UNKNOWN;
  const at = { path: `/room/${notice.code}`, tag: `${notice.code}-turn` };
  const room = `Room ${notice.code}`;
  switch (notice.kind) {
    case "started":
      return { ...at, title: "The game has started", body: notice.yourTurn ? `It’s your turn. ${room}` : room };
    case "turn":
      return { ...at, title: "It’s your turn", body: room };
    case "offer":
      return { ...at, title: `${notice.from} offers you a trade`, body: room, tag: `${notice.code}-offer` };
    case "clock":
      return { ...at, title: `${notice.seconds} seconds left to play`, body: `Then you are out of the game. ${room}` };
    default:
      return { ...UNKNOWN, ...at };
  }
}

interface Windows {
  matchAll(which: { type: "window"; includeUncontrolled: boolean }): Promise<readonly Pick<WindowClient, "url" | "visibilityState" | "focus">[]>;
  openWindow(url: string): Promise<unknown>;
}
interface WindowClient {
  url: string;
  visibilityState: "visible" | "hidden";
  focus(): Promise<unknown>;
}

const pathOf = (url: string): string => new URL(url).pathname;
const pages = (windows: Windows) => windows.matchAll({ type: "window", includeUncontrolled: true });

/** What to show for what arrived: nothing if the player looks at that very room (they came back while it was on its way). */
export async function arrived(read: () => Notice, windows: Windows): Promise<Shown | null> {
  let notice: Notice | null = null;
  try {
    notice = read();
  } catch {
    // Said as unknown.
  }
  const shown = shownAs(notice);
  const looking = (await pages(windows)).some((page) => page.visibilityState === "visible" && pathOf(page.url) === shown.path);
  return looking ? null : shown;
}

/** A tap: the page that has the room open comes to the front, or a new one opens and offers the seat. */
export async function tapped(path: string, windows: Windows): Promise<void> {
  const page = (await pages(windows)).find(({ url }) => pathOf(url) === path);
  await (page ? page.focus() : windows.openWindow(path));
}
