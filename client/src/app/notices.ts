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
  matchAll(which: { type: "window"; includeUncontrolled: boolean }): Promise<readonly WindowClient[]>;
  openWindow(url: string): Promise<unknown>;
}
interface WindowClient {
  id: string;
  /** The address it was loaded with: a room made or joined on the home page is not in it. */
  url: string;
  visibilityState: "visible" | "hidden";
  focus(): Promise<unknown>;
}

const pathOf = (url: string): string => new URL(url).pathname;
const pages = (windows: Windows) => windows.matchAll({ type: "window", includeUncontrolled: true });

const ROOMS = "rooms";

/** Which room each open page has: the pages say so (`Ask`), as only they know. Kept, since the browser stops a service worker between two notices. */
export class Rooms {
  constructor(
    private readonly stores: Pick<CacheStorage, "open">,
    private readonly windows: Windows,
  ) {}

  /** This page took a seat in the room, or (null) left it. */
  async say(page: string, code: string | null): Promise<void> {
    const store = await this.stores.open(ROOMS);
    const open = new Set((await pages(this.windows)).map(({ id }) => `/${id}`));
    for (const said of await store.keys()) if (!open.has(pathOf(said.url))) await store.delete(said);
    await store.put(`/${page}`, new Response(code === null ? "/" : `/room/${code}`));
  }

  /** The open pages that have the room at this address. */
  async at(path: string): Promise<WindowClient[]> {
    const store = await this.stores.open(ROOMS).catch(() => null);
    const all = await pages(this.windows);
    const paths = await Promise.all(all.map(async ({ id, url }) => (await (await store?.match(`/${id}`).catch(() => undefined))?.text()) ?? pathOf(url)));
    return all.filter((_, i) => paths[i] === path);
  }
}

/** What to show for what arrived, and whether the player looks at that very room (they came back while it was on its way). */
export async function arrived(read: () => Notice, rooms: Rooms): Promise<Shown & { looking: boolean }> {
  let notice: Notice | null = null;
  try {
    notice = read();
  } catch {
    // Said as unknown.
  }
  const shown = shownAs(notice);
  return { ...shown, looking: (await rooms.at(shown.path)).some((page) => page.visibilityState === "visible") };
}

/**
 * Shows it. Also to who looks at the room, but without a sound and gone at once: an iPhone takes the address away from a site whose
 * notices show nothing (Safari counts to three).
 */
export async function show({ title, body, tag, path, looking }: Shown & { looking: boolean }, phone: Pick<ServiceWorkerRegistration, "showNotification" | "getNotifications">): Promise<void> {
  const how = { body, tag, icon: "/icons/app-192.png", badge: "/icons/badge-96.png", data: path };
  // `renotify`: the next turn is heard as well as the first. (Not in TypeScript's types: Safari and Firefox don't have it.)
  await phone.showNotification(title, (looking ? { ...how, silent: true } : { ...how, renotify: true }) as NotificationOptions);
  if (looking) for (const shown of await phone.getNotifications({ tag })) shown.close();
}

/** A tap: the page that has the room open comes to the front, or a new one opens and offers the seat. */
export async function tapped(path: string, rooms: Rooms, windows: Windows): Promise<void> {
  const [page] = await rooms.at(path);
  await (page ? page.focus() : windows.openWindow(path));
}
