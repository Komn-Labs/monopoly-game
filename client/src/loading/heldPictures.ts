/**
 * The pictures the page has fetched and holds on to, and whether one is here to be drawn.
 * It imports nothing of the game, so that anything that draws may ask it.
 */
import { useEffect, useSyncExternalStore } from "react";

/** How many times each is asked for, and how long before asking again (twice as long the next time). */
export const TRIES = 3;
export const RETRY_MS = 500;

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Tries up to three times, waiting longer each time. Says whether it worked; never fails. */
export async function tryHard(attempt: () => Promise<unknown>): Promise<boolean> {
  for (let tries = 1; ; tries++) {
    try {
      await attempt();
      return true;
    } catch {
      if (tries >= TRIES) return false;
      await pause(RETRY_MS * 2 ** (tries - 1));
    }
  }
}

/** Held on to for as long as the page is open: the browser may forget a picture nothing uses, and ask for it again. */
const kept = new Map<string, HTMLImageElement>();
/** On their way: one asked for behind a page, and then by the page that needs it, is fetched once. */
const coming = new Map<string, Promise<HTMLImageElement>>();
const listeners = new Set<() => void>();

/** Fetches a picture and holds on to it; at once if it is held already. */
export function openImage(url: string): Promise<HTMLImageElement> {
  const held = kept.get(url);
  if (held) return Promise.resolve(held);
  const already = coming.get(url);
  if (already) return already;
  const picture = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      kept.set(url, image);
      resolve(image);
      for (const listener of listeners) listener();
    };
    image.onerror = () => reject(new Error(`No picture at ${url}`));
    image.src = url;
  }).finally(() => coming.delete(url));
  coming.set(url, picture);
  return picture;
}

/** Whether any picture is on its way. */
export const anyComing = (): boolean => coming.size > 0;

/** Drawn without a browser (tests), every picture counts as here. */
export const isHeld = (url: string): boolean => typeof Image === "undefined" || kept.has(url);

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Whether these pictures are all here. If not, they are asked for, and again when the internet is back or the page is
 * seen again, and the component is drawn again once they have come. Until then it draws something else in their place: a
 * phone with no internet may have a piece's coin and not its other pictures.
 */
export function usePicturesHere(...urls: readonly string[]): boolean {
  const here = (): boolean => urls.every(isHeld);
  const now = useSyncExternalStore(subscribe, here, here);
  const list = urls.join("\n");
  useEffect(() => {
    if (now) return;
    const ask = () => {
      if (document.hidden) return;
      for (const url of list.split("\n")) void tryHard(() => openImage(url));
    };
    ask();
    window.addEventListener("online", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.removeEventListener("online", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [now, list]);
  return now;
}
