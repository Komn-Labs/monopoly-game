import { rollDice, type DiceRoll } from "../movement.js";
import { nextRandom } from "../rng.js";
import type { GameState } from "../types.js";

/** Roll two dice with the game's own generator, advancing it. Changes `draft.rng`. */
export function rollGameDice(draft: GameState): DiceRoll {
  return rollDice(() => nextRandom(draft));
}
