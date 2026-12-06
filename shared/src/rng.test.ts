import { describe, expect, it } from "vitest";
import { createGame, nextFloat, nextRandom, rollDice, seedRng, type GameState, type RngState } from "./index.js";
import { rollGameDice } from "./rules/dice.js";
import { deepFreeze, makePlayers, newGame } from "./testUtils.js";

function sequence(start: RngState, count: number): number[] {
  const values: number[] = [];
  let state = start;
  for (let i = 0; i < count; i++) {
    const [value, next] = nextFloat(state);
    values.push(value);
    state = next;
  }
  return values;
}

function rolls(game: GameState, count: number) {
  return Array.from({ length: count }, () => rollGameDice(game));
}

describe("seeded random numbers", () => {
  it("give the same sequence for the same seed", () => {
    expect(sequence(seedRng("abc"), 1000)).toEqual(sequence(seedRng("abc"), 1000));
  });

  it("give different sequences for different seeds", () => {
    expect(sequence(seedRng("abc"), 20)).not.toEqual(sequence(seedRng("abd"), 20));
    expect(sequence(seedRng(""), 20)).not.toEqual(sequence(seedRng(" "), 20));
  });

  it("stay in the range [0, 1)", () => {
    for (const value of sequence(seedRng("range"), 100_000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("store the state as four unsigned 32-bit integers", () => {
    let state = seedRng("ints");
    for (let i = 0; i < 1000; i++) {
      expect(state).toHaveLength(4);
      for (const n of state) expect(Number.isInteger(n) && n >= 0 && n < 2 ** 32).toBe(true);
      state = nextFloat(state)[1];
    }
  });

  it("nextFloat doesn't change the state it is given", () => {
    const state = deepFreeze(seedRng("frozen"));
    expect(() => nextFloat(state)).not.toThrow();
    expect(state).toEqual(seedRng("frozen"));
  });

  it("nextRandom advances the stored state", () => {
    const holder = { rng: seedRng("holder") };
    const first = nextRandom(holder);
    const second = nextRandom(holder);

    expect([first, second]).toEqual(sequence(seedRng("holder"), 2));
    expect(holder.rng).toEqual(nextFloat(nextFloat(seedRng("holder"))[1])[1]);
  });

  it("continue the same sequence after a JSON round trip (save and load)", () => {
    let state = seedRng("save");
    for (let i = 0; i < 50; i++) state = nextFloat(state)[1];
    const loaded = JSON.parse(JSON.stringify(state)) as RngState;

    expect(sequence(loaded, 100)).toEqual(sequence(state, 100));
  });
});

describe("game dice", () => {
  // Known answers. If this fails, the generator changed, and replays and
  // saved games from before the change will play out differently.
  it("roll known values for a known seed", () => {
    const holder = { rng: seedRng("abc") };
    const dice = Array.from({ length: 5 }, () => rollDice(() => nextRandom(holder)));
    expect(dice).toEqual([
      [5, 2],
      [6, 4],
      [2, 6],
      [6, 6],
      [3, 4],
    ]);
  });

  it("are the same for two games with the same seed", () => {
    expect(rolls(newGame(3, undefined, "match"), 200)).toEqual(rolls(newGame(3, undefined, "match"), 200));
  });

  it("differ between games with different seeds", () => {
    expect(rolls(newGame(3, undefined, "one"), 20)).not.toEqual(rolls(newGame(3, undefined, "two"), 20));
  });

  it("differ between unseeded games", () => {
    const a = createGame({ players: makePlayers(2) });
    const b = createGame({ players: makePlayers(2) });
    expect(a.rng).not.toEqual(b.rng);
  });

  it("are fair: each face and doubles come up about 1 in 6", () => {
    const game = newGame(2, undefined, "fairness");
    const total = 60_000;
    const faces = [0, 0, 0, 0, 0, 0];
    let doubles = 0;
    for (const [a, b] of rolls(game, total)) {
      faces[a - 1]!++;
      faces[b - 1]!++;
      if (a === b) doubles++;
    }
    // Each face expects 20,000 of 120,000 dice; allow ±3%.
    for (const count of faces) expect(Math.abs(count - 20_000)).toBeLessThan(600);
    // Doubles expect 10,000 of 60,000 rolls; allow ±4%.
    expect(Math.abs(doubles - 10_000)).toBeLessThan(400);
  });
});
