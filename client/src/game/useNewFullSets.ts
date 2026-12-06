import { useEffect, useRef, useState } from "react";
import { groupTiles, type ColorGroup, type GameState } from "@game/shared";
import { fullSets, newFullSets } from "./fullSets.js";

/**
 * Colour sets completed while watching ("orange:p2"), so their tiles and
 * cards shine once. A set stays "new" (its shine isn't replayed) until
 * something is built on it or the turn passes; sets owned when the game is
 * opened aren't new.
 */
export function useNewFullSets(view: GameState): Set<string> {
  const now = fullSets(view);
  const signature = [...now].sort().join(",");
  const previous = useRef(now);
  const [fresh, setFresh] = useState<string[]>([]);

  useEffect(() => {
    const added = newFullSets(previous.current, now);
    previous.current = now;
    setFresh((keys) => [...keys.filter((key) => now.has(key)), ...added]);
    // Runs when the whole sets change (`now` changes exactly when `signature` does).
  }, [signature]);

  const turn = view.currentPlayerIndex;
  useEffect(() => setFresh([]), [turn]);

  const unbuilt = (key: string) =>
    groupTiles(key.split(":")[0] as ColorGroup).every((index) => (view.properties[index]?.buildings ?? 0) === 0);
  return new Set(fresh.filter((key) => now.has(key) && unbuilt(key)));
}
