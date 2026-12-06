/**
 * Seeded random numbers for the game, so the same seed and the same actions
 * always produce the same game (repeatable tests, replays, save and load).
 *
 * Generator: sfc32 (128-bit state), seeded by hashing a text seed with cyrb128.
 * The state is four plain numbers, so it lives inside GameState and survives
 * JSON. Not cryptographic: the server picks a strong random seed and keeps the
 * state secret.
 */

/** Generator state: four unsigned 32-bit integers. */
export type RngState = [number, number, number, number];

/** Hash a text seed into a starting state (cyrb128). */
function hashSeed(seed: string): RngState {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** One sfc32 step: a number in [0, 1) and the next state. Doesn't change `state`. */
export function nextFloat(state: Readonly<RngState>): [value: number, next: RngState] {
  let [a, b, c, d] = state;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return [(t >>> 0) / 4294967296, [a >>> 0, b >>> 0, c >>> 0, d >>> 0]];
}

/** Starting state for a text seed. */
export function seedRng(seed: string): RngState {
  let state = hashSeed(seed);
  // The first few outputs of sfc32 are poorly mixed; skip them.
  for (let i = 0; i < 15; i++) state = nextFloat(state)[1];
  return state;
}

/** A seed for when none is given. The server should pass its own strong random seed instead. */
export function randomSeed(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** A shuffled copy of `items` (Fisher–Yates), using and advancing `holder.rng`. */
export function shuffle<T>(items: readonly T[], holder: { rng: RngState }): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(holder) * (i + 1));
    const swap = result[i]!;
    result[i] = result[j]!;
    result[j] = swap;
  }
  return result;
}

/**
 * Take the next number in [0, 1) from the generator stored in `holder.rng`,
 * advancing it. For use on a draft state inside a rule.
 */
export function nextRandom(holder: { rng: RngState }): number {
  const [value, next] = nextFloat(holder.rng);
  holder.rng = next;
  return value;
}
