import { BOARD_SIZE } from "./board.js";

export type DiceRoll = readonly [number, number];

/** Roll two six-sided dice. Pass `random` to make rolls predictable in tests. */
export function rollDice(random: () => number = Math.random): DiceRoll {
  const die = () => Math.floor(random() * 6) + 1;
  return [die(), die()];
}

export function isDoubles([a, b]: DiceRoll): boolean {
  return a === b;
}

export function diceTotal([a, b]: DiceRoll): number {
  return a + b;
}

/** Move `steps` tiles forward from `position`, wrapping round the board. */
export function advance(position: number, steps: number): { position: number; passedStart: boolean } {
  const raw = position + steps;
  return { position: raw % BOARD_SIZE, passedStart: raw >= BOARD_SIZE };
}
