/** Each die rolls its own way, for 1 to 3 seconds, and ends square. */
import { describe, expect, it } from "vitest";
import { MAX_ROLL_MS, MIN_ROLL_MS, randomDie, randomTumble, tumbleMs } from "./diceTumble.js";

/** A repeatable stand-in for Math.random. */
function sequence(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

const many = Array.from({ length: 500 }, (_, i) => randomDie(sequence(i + 1)));

describe("the dice's movement", () => {
  it("takes from 1 to 3 seconds, and uses the whole range", () => {
    expect(randomDie(() => 0).ms).toBe(MIN_ROLL_MS);
    expect(randomDie(() => 0.999999).ms).toBe(MAX_ROLL_MS);
    expect(many.every((die) => die.ms >= 1000 && die.ms <= 3000)).toBe(true);
  });

  it("turns whole turns only, so the die ends on its value", () => {
    expect(many.every((die) => die.spin.every((degrees) => Math.abs(degrees % 360) === 0))).toBe(true);
    // Always turning about two axes at least, so it never just spins flat.
    expect(many.every((die) => die.spin[0] !== 0 && die.spin[1] !== 0)).toBe(true);
  });

  it("goes either way about each axis", () => {
    for (const axis of [0, 1, 2] as const) {
      expect(many.some((die) => die.spin[axis] > 0)).toBe(true);
      expect(many.some((die) => die.spin[axis] < 0)).toBe(true);
    }
  });

  it("gives the two dice their own movement, and waits for the slower one", () => {
    const tumble = randomTumble(sequence(7));
    expect(tumble[0]).not.toEqual(tumble[1]);
    expect(tumbleMs(tumble)).toBe(Math.max(tumble[0].ms, tumble[1].ms));
  });

  it("never turns the two dice the same way, and throws them apart", () => {
    const rolls = Array.from({ length: 500 }, (_, i) => randomTumble(sequence(i + 1)));
    const way = ([x, y]: [number, number, number]) => `${Math.sign(x)} ${Math.sign(y)}`;
    expect(rolls.every(([a, b]) => way(a.spin) !== way(b.spin))).toBe(true);
    expect(rolls.every(([a, b]) => a.drift < 0 && b.drift > 0)).toBe(true);
    // Still random: the first die goes every way.
    expect(new Set(rolls.map(([a]) => way(a.spin))).size).toBe(4);
  });
});
