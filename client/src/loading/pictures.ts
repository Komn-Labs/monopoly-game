/**
 * The pictures a page can't look right without, fetched behind a loading page
 * (PicturesPage.tsx), so that no card or coin shows before its picture has
 * arrived: what every game shows, and the pieces in this one (`picturesOf`). The
 * home page needs none of them: it opens at once, and they come behind it
 * (`usePicturesBehind`, 13.7). The walking pieces' big sheets come later (sheets.ts).
 *
 * A picture that fails is asked for again, and in the end left out: a page
 * with a picture missing can be played, one that never opens can't.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { tokenNameFor } from "../board/PlayerToken.js";
import type { Look } from "../themes/look.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { standPicture } from "../screens/lobbyArt.js";
import { savesData } from "./connection.js";
import { lastLook } from "./lastLook.js";

/** How many are fetched at once. */
export const AT_ONCE = 6;
/** How many times each is asked for, and how long before asking again (twice as long the next time). */
export const TRIES = 3;
export const RETRY_MS = 500;
/** After this long the page opens anyway; the rest keep coming behind it. */
export const LONGEST_WAIT_MS = 10_000;

export interface PicturesWait {
  /** How many are done with, arrived or given up on. */
  done: number;
  total: number;
  /** The page may open. */
  ready: boolean;
}

/** Fetches one picture; fails if it can't. */
export type FetchPicture = (url: string) => Promise<void>;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Tries up to three times, waiting longer each time. Says whether it worked; never fails. */
export async function tryHard(attempt: () => Promise<void>): Promise<boolean> {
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

/** Fetches every picture, a few at a time, in order. Never fails. `onDone` is told after each one. */
export async function fetchAll(urls: readonly string[], fetchPicture: FetchPicture, onDone: () => void): Promise<void> {
  const left = [...urls];
  const worker = async (): Promise<void> => {
    for (let url = left.shift(); url !== undefined; url = left.shift()) {
      const picture = url;
      await tryHard(() => fetchPicture(picture));
      onDone();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

/** One wait for a list of pictures, for a page to follow. It begins when `start` is first called, unless `held` says they are all here. */
export function picturesWait(urls: readonly string[], fetchPicture: FetchPicture, held: (url: string) => boolean = () => false) {
  const list = [...new Set(urls)];
  const here = list.every(held);
  let now: PicturesWait = { done: here ? list.length : 0, total: list.length, ready: here };
  let started = here;
  const listeners = new Set<() => void>();
  const change = (next: Partial<PicturesWait>): void => {
    now = { ...now, ...next };
    for (const listener of listeners) listener();
  };
  return {
    now: (): PicturesWait => now,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(): void {
      if (started) return;
      started = true;
      const limit = setTimeout(() => change({ ready: true }), LONGEST_WAIT_MS);
      void fetchAll(list, fetchPicture, () => change({ done: now.done + 1 })).then(() => {
        clearTimeout(limit);
        change({ ready: true });
      });
    },
  };
}

/** Held on to for as long as the page is open: the browser may forget a picture nothing uses, and ask for it again. */
const kept = new Map<string, HTMLImageElement>();
/** On their way: one asked for behind a page, and then by the page that needs it, is fetched once. */
const coming = new Map<string, Promise<HTMLImageElement>>();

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
    };
    image.onerror = () => reject(new Error(`No picture at ${url}`));
    image.src = url;
  }).finally(() => coming.delete(url));
  coming.set(url, picture);
  return picture;
}

const fetchPicture: FetchPicture = async (url) => void (await openImage(url));
/** Drawn without a browser (tests), every picture counts as here. */
const isHeld = (url: string): boolean => typeof Image === "undefined" || kept.has(url);

/** What a page of this theme with these pieces on it must have before it opens: what every game shows, then the pieces. */
export const picturesOf = (look: Look, colors: readonly string[]): string[] => [...look.pictures, ...colors.flatMap((color) => look.piecePictures(tokenNameFor(color)))];

/** What the waiting room shows besides: the board over the players, the theme's picture and button, and the stands of the pieces in it. */
export const roomPictures = (look: Look, colors: readonly string[]): string[] => [...Object.values(look.room), ...colors.map((color) => standPicture(tokenNameFor(color)))];

/** How the pictures of a page are coming. They are settled when the page is first drawn: a piece picked later doesn't close it again. */
export function usePictures(urls: () => readonly string[]): PicturesWait {
  const [wait] = useState(() => picturesWait(urls(), fetchPicture, isHeld));
  useEffect(wait.start, [wait]);
  return useSyncExternalStore(wait.subscribe, wait.now, wait.now);
}

/** Done when these pictures are here, or were waited for long enough; `null` if they are here now. */
export function pictures(urls: readonly string[]): Promise<void> | null {
  const wait = picturesWait(urls, fetchPicture, isHeld);
  if (wait.now().ready) return null;
  return new Promise((done) => {
    wait.subscribe(() => wait.now().ready && done());
    wait.start();
  });
}

/** When the pictures on the page now, and its letters, have come (or failed): they have the line to themselves until then. */
async function pageIsDrawn(): Promise<void> {
  const own = [...document.images].filter((image) => !image.complete).map((image) => new Promise((done) => ["load", "error"].forEach((end) => image.addEventListener(end, done, { once: true }))));
  await Promise.race([Promise.all([...own, document.fonts?.ready]), pause(LONGEST_WAIT_MS)]);
}

/** In the browser's list of what happened when: the home page has all of its own (scripts/check-size.ts looks for it). */
export const BEHIND_MARK = "pictures-behind";

/**
 * Behind a page that needs none of them: what every game and the waiting room show, once the page has all of its own, so that
 * they open sooner. Not with the data saver: then only what is needed is fetched, when it is.
 */
export function usePicturesBehind(): void {
  useEffect(() => {
    if (savesData()) return;
    let left = false;
    // A moment later, when what this page shows has been asked for.
    const timer = setTimeout(() => {
      void pageIsDrawn().then(() => {
        if (left) return;
        performance.mark(BEHIND_MARK);
        void fetchAll([...LOOKS[lastLook()].pictures, ...roomPictures(LOOKS[lastLook()], [])], fetchPicture, () => {});
      });
    }, 100);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, []);
}

/** Once no picture has been on its way for two seconds: what is only for later may then be fetched (app/useApp.ts). */
export async function picturesAtRest(): Promise<void> {
  await pageIsDrawn();
  for (let still = 0; still < 4; still = coming.size > 0 ? 0 : still + 1) await pause(500);
}
