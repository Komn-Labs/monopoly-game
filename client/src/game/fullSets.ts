/**
 * Which colour sets are owned whole, and by whom, so the screen can make a
 * set shine once when someone completes it ("now you can build houses").
 * Reads the view; decides no rules (building still asks the engine).
 */
import { BOARD, groupTiles, type ColorGroup, type GameState, type PlayerId } from "@game/shared";

const GROUPS: ColorGroup[] = [...new Set(BOARD.flatMap((tile) => (tile.type === "property" ? [tile.group] : [])))];

/** Each whole colour set's owner: "orange:p2". Mortgaged tiles count, as for rent. */
export function fullSets(view: GameState): Set<string> {
  const sets = new Set<string>();
  for (const group of GROUPS) {
    const owners = new Set(groupTiles(group).map((index) => view.properties[index]?.owner ?? null));
    const [owner] = owners;
    if (owners.size === 1 && owner) sets.add(setKey(group, owner));
  }
  return sets;
}

export const setKey = (group: ColorGroup, owner: PlayerId) => `${group}:${owner}`;

/** The sets in `after` that weren't whole (or had another owner) in `before`. */
export function newFullSets(before: Set<string>, after: Set<string>): string[] {
  return [...after].filter((key) => !before.has(key));
}
