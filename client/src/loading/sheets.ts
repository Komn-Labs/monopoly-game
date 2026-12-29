/**
 * The walking pieces' big sheets (`Look.motions`), fetched behind the lobby and
 * the game: they are three quarters of all the pictures, and a piece can stand
 * as its still picture until they are here (board/Pieces.tsx, screens/StageFigure.tsx).
 *
 * The characters in this game come first. Once they are here, the other
 * characters' are put in the browser's store, one file at a time, so that
 * picking one is quick; not with the data saver or on a slow connection, and
 * on a phone or a tablet only their still pictures (`picturesFor`).
 * Nothing new is started while the page is hidden or offline.
 */
import { useEffect, useSyncExternalStore } from "react";
import { PLAYER_COLORS } from "@game/shared";
import { tokenNameFor } from "../board/PlayerToken.js";
import { motionPictures, type Look } from "../themes/look.js";
import { touchNow } from "../game/usePhoneLayout.js";
import { connection, savesData, type Connection } from "./connection.js";
import { openImage, tryHard } from "./heldPictures.js";
import { picturesOf } from "./pictures.js";

/** How many of this game's pictures are fetched at once. */
export const NEEDED_AT_ONCE = 2;
/** Slower than this (megabits a second), nothing is fetched that this game doesn't need. */
export const SLOW_MBPS = 1.5;
/** One that hasn't come after this long is given up, so it can't hold up those behind it. */
export const STUCK_MS = 90_000;
/** Less than this many bytes says nothing about how fast a connection is. */
const ENOUGH_BYTES = 200_000;

export interface Fetching {
  /** Fetches a picture and holds it, ready to be drawn. */
  open: (url: string) => Promise<void>;
  /** Only puts it in the browser's store, not in memory. */
  store: (url: string) => Promise<void>;
  /** Something may be started now: the page is seen and online. */
  mayStart: () => boolean;
  /** The connection can spare what this game doesn't need. */
  maySpare: () => boolean;
}

/** Tries a few times, but not for ever. Says whether it came. */
function fetched(attempt: () => Promise<void>): Promise<boolean> {
  return new Promise((resolve) => {
    const stuck = setTimeout(() => resolve(false), STUCK_MS);
    void tryHard(attempt).then((ok) => {
      clearTimeout(stuck);
      resolve(ok);
    });
  });
}

/** Fetches what it is told to want, in that order; see the top of this file. */
export function sheetLoader({ open, store, mayStart, maySpare }: Fetching) {
  let needed: readonly string[] = [];
  let spare: readonly string[] = [];
  let version = 0;
  const opened = new Set<string>();
  const stored = new Set<string>();
  const failed = new Set<string>();
  const opening = new Set<string>();
  /** The one spare picture on its way. */
  let storing: string | null = null;
  const listeners = new Set<() => void>();

  const next = (): void => {
    if (!mayStart()) return;
    const missing = needed.filter((url) => !opened.has(url) && !failed.has(url));
    for (const url of missing) {
      if (opening.size >= NEEDED_AT_ONCE) return;
      // One that is being stored is opened once it is, not fetched twice.
      if (opening.has(url) || url === storing) continue;
      opening.add(url);
      void fetched(() => open(url)).then((ok) => {
        opening.delete(url);
        (ok ? opened : failed).add(url);
        version++;
        for (const listener of listeners) listener();
        next();
      });
    }
    if (missing.length > 0 || storing !== null || !maySpare()) return;
    const url = spare.find((u) => !opened.has(u) && !stored.has(u) && !failed.has(u));
    if (url === undefined) return;
    storing = url;
    void fetched(() => store(url)).then((ok) => {
      storing = null;
      (ok ? stored : failed).add(url);
      next();
    });
  };

  return {
    /** What this game needs, first things first, and what would be good to have. Takes the place of what was wanted before. */
    want(now: { needed: readonly string[]; spare: readonly string[] }): void {
      needed = [...new Set(now.needed)];
      spare = now.spare.filter((url) => !needed.includes(url));
      failed.clear();
      next();
    },
    /** The page is seen again, or back online: go on, and try again what failed. */
    wake(): void {
      if (!mayStart()) return;
      failed.clear();
      next();
    },
    isOpen: (url: string): boolean => opened.has(url),
    version: (): number => version,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

type Timing = Pick<PerformanceResourceTiming, "startTime" | "responseEnd" | "transferSize">;

/** How fast files have come so far, in megabits a second, over the time something was on its way; undefined if too little came to say. */
export function measuredMbps(files: readonly Timing[]): number | undefined {
  // What the browser had already says nothing.
  const fetched = files.filter((file) => file.transferSize > 0 && file.responseEnd > file.startTime).sort((a, b) => a.startTime - b.startTime);
  let bytes = 0;
  let ms = 0;
  let until = 0;
  for (const file of fetched) {
    bytes += file.transferSize;
    ms += Math.max(0, file.responseEnd - Math.max(until, file.startTime));
    until = Math.max(until, file.responseEnd);
  }
  return bytes < ENOUGH_BYTES ? undefined : (bytes * 8) / 1000 / ms;
}

/** Whether a connection can spare what this game doesn't need: by what the browser says, and by how fast the pictures came. */
export function canSpare(line: Connection | undefined, mbps: number | undefined): boolean {
  if (line?.saveData || line?.effectiveType === "slow-2g" || line?.effectiveType === "2g") return false;
  return mbps === undefined || mbps >= SLOW_MBPS;
}

const loader = sheetLoader({
  async open(url) {
    const image = await openImage(url);
    // Unpacked before it is drawn, so the piece doesn't vanish for a moment as it starts to use it.
    await image.decode?.().catch(() => undefined);
  },
  async store(url) {
    const answer = await fetch(url, { priority: "low" });
    if (!answer.ok) throw new Error(`No picture at ${url}`);
    await answer.blob();
  },
  mayStart: () => !document.hidden && navigator.onLine !== false,
  maySpare: () => canSpare(connection(), measuredMbps(performance.getEntriesByType("resource") as PerformanceResourceTiming[])),
});

/**
 * The pictures of a game with these colours in this theme: what it needs, and what would be good to have, the other pieces.
 * A phone or a tablet, often on mobile data, gets only the others' still pictures: their sheets are 6 MB, and one that is
 * picked fetches its own (13.7). With the data saver no piece walks: each stands as its still picture.
 */
export function picturesFor(look: Look, colors: readonly string[], { touch, saving }: { touch: boolean; saving: boolean }): { needed: string[]; spare: string[] } {
  const every = PLAYER_COLORS.map((color) => color.value);
  const sheets = (list: readonly string[]) =>
    list.flatMap((color) => {
      const motions = look.motions(tokenNameFor(color));
      return motions ? motionPictures(motions) : [];
    });
  // The first ones are here already, unless a piece was picked, or the host picked another theme, since the page opened.
  return {
    needed: [...picturesOf(look, colors), ...look.laterPictures, ...(saving ? [] : sheets(colors))],
    spare: [...every.flatMap((color) => look.piecePictures(tokenNameFor(color))), ...(touch ? [] : sheets(every))],
  };
}

/** Fetches the pictures of the characters on this page, then the others'. */
export function useSheets(look: Look, colors: readonly string[]): void {
  const key = colors.join();
  useEffect(() => loader.want(picturesFor(look, key ? key.split(",") : [], { touch: touchNow(), saving: savesData() })), [look, key]);
  useEffect(() => {
    document.addEventListener("visibilitychange", loader.wake);
    window.addEventListener("online", loader.wake);
    return () => {
      document.removeEventListener("visibilitychange", loader.wake);
      window.removeEventListener("online", loader.wake);
    };
  }, []);
}

/** Drawn without a browser (tests), every picture counts as here. */
const ALL_HERE = -1;

/** Says whether these sheets are here to be drawn. The component is drawn again as they come. */
export function useSheetsHere(): (urls: readonly string[]) => boolean {
  const version = useSyncExternalStore(loader.subscribe, loader.version, () => ALL_HERE);
  return (urls) => version === ALL_HERE || urls.every(loader.isOpen);
}
