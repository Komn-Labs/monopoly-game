/**
 * Where the app keeps the player's online seat (game/onlineSession.ts).
 *
 * A browser tab uses `sessionStorage`, which goes with the tab. Android closes
 * an app it needs the memory of, a phone call being enough, and the seat would
 * go with it. The app is one window, so the seat can stay on the phone. Only for
 * a while: an old one would bring back a game everyone has left.
 */
import type { SessionStorage } from "../game/onlineSession.js";

/** A seat not used for this long is forgotten. The server gives it up far sooner; the player can then watch the game. */
export const SEAT_KEPT_MS = 30 * 60_000;

const usedKey = (key: string): string => `${key}.used`;

export function seatStorage(kept: SessionStorage, now: () => number = Date.now): SessionStorage {
  const removeItem = (key: string): void => {
    kept.removeItem(key);
    kept.removeItem(usedKey(key));
  };
  return {
    getItem(key) {
      const used = Number(kept.getItem(usedKey(key)));
      if (now() - used <= SEAT_KEPT_MS) return kept.getItem(key);
      removeItem(key);
      return null;
    },
    setItem(key, value) {
      kept.setItem(key, value);
      kept.setItem(usedKey(key), String(now()));
    },
    removeItem,
  };
}
