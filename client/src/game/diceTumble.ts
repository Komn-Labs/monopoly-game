/**
 * How the dice move in one roll. Each die gets its own direction and its own
 * time, at random, and the two never turn the same way. This is only for show: the values come from the engine,
 * and each screen makes up its own movement.
 */

/** A die rolls for at least this long, and at most MAX_ROLL_MS. */
export const MIN_ROLL_MS = 1000;
export const MAX_ROLL_MS = 3000;

export interface DieTumble {
  ms: number;
  /** Degrees turned about each axis: whole turns, so the die ends on its value. */
  spin: [x: number, y: number, z: number];
  /** How far it is thrown to the side (negative: left, for the first die) and upwards, in em. */
  drift: number;
  lift: number;
}

export type Tumble = [DieTumble, DieTumble];

export function randomDie(random: () => number = Math.random): DieTumble {
  const ms = Math.round(MIN_ROLL_MS + random() * (MAX_ROLL_MS - MIN_ROLL_MS));
  const either = () => (random() < 0.5 ? -1 : 1);
  // A longer roll makes more turns (1 to 3), so no roll looks slow or frantic.
  const turns = Math.round(ms / 1000);
  return {
    ms,
    spin: [either() * turns * 360, either() * turns * 360, (Math.floor(random() * 3) - 1) * 360],
    drift: either() * (0.2 + random() * 0.5),
    lift: 0.2 + random() * 0.4,
  };
}

/** Both dice for one roll. They never turn the same way: neither follows the other. */
export function randomTumble(random: () => number = Math.random): Tumble {
  const first = randomDie(random);
  const second = randomDie(random);
  const way = (die: DieTumble, axis: 0 | 1) => Math.sign(die.spin[axis]);
  if (way(first, 0) === way(second, 0) && way(first, 1) === way(second, 1)) {
    // Turn the second the other way about one of the two, picked at random.
    second.spin[random() < 0.5 ? 0 : 1] *= -1;
  }
  // Each is thrown away from the other, so they don't meet.
  first.drift = -Math.abs(first.drift);
  second.drift = Math.abs(second.drift);
  return [first, second];
}

/** How long until both dice have stopped. */
export const tumbleMs = (tumble: Tumble) => Math.max(tumble[0].ms, tumble[1].ms);
