/**
 * The pictures a game can't look right without, fetched once when the page is
 * opened, behind a loading page (PicturesPage.tsx), so that no card or coin
 * shows before its picture has arrived. The walking pieces' big sheets are not
 * among them: they come later (sheets.ts).
 *
 * A picture that fails is asked for again, and in the end left out: a page
 * with a picture missing can be played, one that never opens can't.
 */
import { useEffect, useSyncExternalStore } from "react";
import { LOOKS } from "../themes/ThemeRoot.js";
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

/** One wait for a list of pictures, for a page to follow. It begins when `start` is first called. */
export function picturesWait(urls: () => readonly string[], fetchPicture: FetchPicture) {
  let now: PicturesWait = { done: 0, total: 0, ready: false };
  let started = false;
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
      const list = [...new Set(urls())];
      change({ total: list.length });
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

/** Fetches a picture and holds on to it; at once if it is held already. */
export function openImage(url: string): Promise<HTMLImageElement> {
  const held = kept.get(url);
  if (held) return Promise.resolve(held);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      kept.set(url, image);
      resolve(image);
    };
    image.onerror = () => reject(new Error(`No picture at ${url}`));
    image.src = url;
  });
}

const wait = picturesWait(() => LOOKS[lastLook()].pictures, async (url) => void (await openImage(url)));

/** How the pictures are coming; the first page to ask starts them. */
export function usePictures(): PicturesWait {
  useEffect(wait.start, []);
  return useSyncExternalStore(wait.subscribe, wait.now, wait.now);
}
