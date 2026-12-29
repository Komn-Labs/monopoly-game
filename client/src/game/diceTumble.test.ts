/** Each die is thrown, tumbles, lands, bounces and settles: from the number it showed to the rolled one. */
import { describe, expect, it } from "vitest";
import { THEMES } from "@game/shared";
import {
  FACES,
  MAX_ROLL_MS,
  MIN_ROLL_MS,
  THROWS,
  X,
  Y,
  Z,
  axisAngle,
  combine,
  faceDirection,
  faceUp,
  inverse,
  liesAs,
  randomDie,
  randomTumble,
  restingTurn,
  standingHeight,
  tumbleMs,
  turnAbout,
  turnVector,
  type DieFrame,
  type DieTumble,
  type ThrowStyle,
} from "./diceTumble.js";

/** A repeatable stand-in for Math.random. */
function sequence(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

const STYLES = Object.entries(THROWS) as Array<[string, ThrowStyle]>;
const angleBetween = (a: readonly number[], b: readonly number[]) =>
  Math.acos(Math.min(1, Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)));
/** Degrees turned from one frame to the next. */
const stepDegrees = (die: DieTumble) =>
  die.frames.slice(1).map((frame, i) => (axisAngle(combine(frame.turn, inverse(die.frames[i]!.turn))).angle * 180) / Math.PI);

describe("turns", () => {
  it("turn a direction the way CSS rotate3d does (a quarter turn about y takes the top to the right)", () => {
    const right = turnVector(turnAbout(Y, Math.PI / 2), Z);
    expect(right[0]).toBeCloseTo(1);
    expect(right[2]).toBeCloseTo(0);
    // About x, a quarter turn takes the top up the screen (y is down).
    expect(turnVector(turnAbout(X, Math.PI / 2), Z)[1]).toBeCloseTo(-1);
  });

  it("put each face on top, the right way round, when the die rests on it", () => {
    for (const face of FACES) {
      expect(faceDirection(restingTurn(face), face)[2]).toBeCloseTo(1);
      expect(faceUp(restingTurn(face))).toBe(face);
      expect(liesAs(restingTurn(face), face)).toBe(true);
      // A quarter turn about the vertical leaves the same face on top, but the pips the wrong way round.
      if (face !== 1 && face !== 4 && face !== 5) {
        expect(liesAs(combine(turnAbout(Z, Math.PI / 2), restingTurn(face)), face)).toBe(false);
      }
    }
  });

  it("put opposite faces opposite, adding up to 7", () => {
    const turn = turnAbout([0.3, -0.8, 0.5], 2.2);
    for (const face of FACES) {
      const [a, b] = [faceDirection(turn, face), faceDirection(turn, 7 - face)];
      for (const axis of [0, 1, 2]) expect(a[axis]! + b[axis]!).toBeCloseTo(0);
    }
  });

  it("stand the centre higher on an edge or a corner than on a face", () => {
    expect(standingHeight(restingTurn(3))).toBeCloseTo(0);
    expect(standingHeight(turnAbout(Y, Math.PI / 4))).toBeCloseTo(3 * (Math.SQRT2 - 1));
    expect(standingHeight(combine(turnAbout(X, Math.atan(Math.SQRT1_2)), turnAbout(Y, Math.PI / 4)))).toBeCloseTo(3 * (Math.sqrt(3) - 1));
  });
});

describe("a die's roll", () => {
  const many = Array.from({ length: 300 }, (_, i) => randomDie(1 + (i % 6), 1 + ((i * 5) % 6), i % 2 ? 1 : -1, undefined, sequence(i + 1)));

  it("takes from 1 to 3 seconds, and uses the whole range", () => {
    expect(randomDie(1, 1, -1, undefined, () => 0).ms).toBe(MIN_ROLL_MS);
    expect(randomDie(1, 1, -1, undefined, () => 0.999999).ms).toBe(MAX_ROLL_MS);
    expect(many.every((die) => die.ms >= MIN_ROLL_MS && die.ms <= MAX_ROLL_MS)).toBe(true);
  });

  it("has a frame at the start, at the end, and every 25 ms or so between", () => {
    for (const die of many) {
      expect(die.frames[0]!.at).toBe(0);
      expect(die.frames.at(-1)!.at).toBe(die.ms);
      const gaps = die.frames.slice(1).map((frame, i) => frame.at - die.frames[i]!.at);
      expect(Math.min(...gaps)).toBeGreaterThan(0);
      expect(Math.max(...gaps)).toBeLessThanOrEqual(25.01);
    }
  });

  it("starts lying still on the number it showed, and ends on the rolled one, every number on both dice in every theme", () => {
    for (const [, style] of STYLES) {
      for (const from of FACES) {
        for (const to of FACES) {
          for (const side of [-1, 1] as const) {
            for (const seed of [1, 2, 3]) {
              const die = randomDie(from, to, side, style, sequence(seed * 100 + from * 7 + to));
              const [first, last] = [die.frames[0]!, die.frames.at(-1)!];
              expect(liesAs(first.turn, from)).toBe(true);
              expect(liesAs(last.turn, to)).toBe(true);
              expect(faceUp(last.turn)).toBe(to);
              expect([first.x, first.y, first.z, last.x, last.y, last.z]).toEqual([0, 0, 0, 0, 0, 0]);
              // Lying still on it for the last stretch too, so it comes to rest rather than stopping dead.
              const nearEnd = die.frames.filter((frame) => frame.at > die.ms - 60);
              expect(nearEnd.every((frame) => faceUp(frame.turn) === to)).toBe(true);
            }
          }
        }
      }
    }
  });

  it("can't be read from its first part: up to the last landing it moves the same whatever the number", () => {
    for (const [, style] of STYLES) {
      for (const seed of [11, 12, 13, 14]) {
        const rolls = FACES.map((to) => randomDie(2, to, -1, style, sequence(seed)));
        const ms = rolls[0]!.ms;
        expect(rolls.every((die) => die.ms === ms)).toBe(true);
        // The first third of every roll is the same, frame for frame.
        const early = (die: DieTumble) => die.frames.filter((frame) => frame.at <= ms / 3);
        for (const die of rolls.slice(1)) expect(early(die)).toEqual(early(rolls[0]!));
        expect(early(rolls[0]!).length).toBeGreaterThan(10);
      }
    }
  });

  it("never sinks into the table: it touches it on a face, an edge or a corner", () => {
    for (const die of many) {
      for (const frame of die.frames) expect(frame.z).toBeGreaterThanOrEqual(standingHeight(frame.turn) - 1e-9);
    }
  });

  it("turns smoothly: never more than 40° from one frame to the next", () => {
    // The browser turns the short way between frames, so a bigger step could turn the wrong way.
    for (const [, style] of STYLES) {
      for (let seed = 1; seed <= 100; seed++) {
        const die = randomDie(1 + (seed % 6), 6 - (seed % 6), -1, style, sequence(seed));
        expect(Math.max(...stepDegrees(die))).toBeLessThan(40);
      }
    }
  });

  it("tumbles in the air about one axis, a new one after each bounce", () => {
    for (const [, style] of STYLES) {
      for (let seed = 1; seed <= 50; seed++) {
        const die = randomDie(3, 4, 1, style, sequence(seed));
        const air = die.frames.filter((frame) => frame.at < die.ms * style.air);
        const axes = air.slice(1).map((frame, i) => axisAngle(combine(frame.turn, inverse(air[i]!.turn))).axis);
        // Steady through the first hop…
        const firstHop = axes.slice(0, 5);
        expect(firstHop.every((axis) => angleBetween(axis, firstHop[0]!) < 0.01)).toBe(true);
        // …and it changes over the roll.
        expect(Math.max(...axes.map((axis) => angleBetween(axis, axes[0]!)))).toBeGreaterThan(0.3);
      }
    }
  });

  it("is thrown up, lands and bounces: each hop shorter than the one before, and on the whole lower", () => {
    for (const [, style] of STYLES) {
      const peaks: number[][] = [];
      for (let seed = 1; seed <= 200; seed++) {
        const die = randomDie(1 + (seed % 6), 1 + ((seed * 5) % 6), seed % 2 ? 1 : -1, style, sequence(seed));
        expect(die.hits).toHaveLength(style.hops);
        const starts = [0, ...die.hits.slice(0, -1)];
        const hops = die.hits.map((hit, i) => die.frames.filter((frame) => frame.at >= starts[i]! && frame.at <= hit));
        hops.forEach((hop, i) => {
          // It touches the table where it hits it…
          const landing = hop.at(-1)!;
          expect(landing.at).toBe(die.hits[i]);
          expect(landing.z - standingHeight(landing.turn)).toBeCloseTo(0, 9);
          // …and is clear of it in the middle of the hop.
          const middle = hop[Math.floor(hop.length / 2)]!;
          expect(middle.z - standingHeight(middle.turn)).toBeGreaterThan(0);
          if (i > 0) expect(die.hits[i]! - starts[i]!).toBeLessThan(die.hits[i - 1]! - starts[i - 1]!);
        });
        peaks.push(hops.map((hop) => Math.max(...hop.map((frame) => frame.z))));
        // Thrown high: the first hop goes up by most of the theme's lift.
        expect(peaks.at(-1)![0]).toBeGreaterThan(style.lift[0] * 0.9);
      }
      // A die that meets the table on a corner stands higher, so one bounce can top the one
      // before; but on the whole each is lower.
      const average = (hop: number) => peaks.reduce((sum, p) => sum + p[hop]!, 0) / peaks.length;
      for (let hop = 1; hop < style.hops; hop++) expect(average(hop)).toBeLessThan(average(hop - 1));
    }
  });

  it("rolls over an edge into its place after landing, without sliding, and rocks to a stop", () => {
    for (const [, style] of STYLES) {
      for (let seed = 1; seed <= 50; seed++) {
        const die = randomDie(1, 6, -1, style, sequence(seed));
        const rolling = die.frames.filter((frame) => frame.at > die.ms * style.air + 1);
        // On the table all the while: the centre only rises as it tips over an edge.
        expect(rolling.every((frame) => Math.abs(frame.z - standingHeight(frame.turn)) < 1e-9)).toBe(true);
        // Each edge it rolls over drops it flat onto a face, before it rocks to a stop.
        expect(die.drops.length).toBeGreaterThanOrEqual(style.edges[0]);
        expect(die.drops.length).toBeLessThanOrEqual(style.edges[1]);
        for (const drop of die.drops) {
          expect(drop).toBeGreaterThan(die.hits.at(-1)!);
          expect(drop).toBeLessThan(die.ms);
          expect(standingHeight(die.frames.find((frame) => frame.at === drop)!.turn)).toBeCloseTo(0, 9);
        }
        // The first die comes back from the left.
        expect(rolling[0]!.x).toBeLessThan(-1);
        const turned = stepDegrees(die).slice(-rolling.length).reduce((sum, step) => sum + step, 0);
        expect(turned).toBeGreaterThan(90 * style.edges[0] - 1);
        // It rolls rather than slides: its top turns the way it goes (the turn is about the table's
        // axis across its way, z × the way it moves).
        rolling.slice(1).forEach((frame, i) => {
          const before = rolling[i]!;
          const [vx, vy] = [frame.x - before.x, frame.y - before.y];
          if (Math.hypot(vx, vy) < 0.05) return;
          const { axis, angle } = axisAngle(combine(frame.turn, inverse(before.turn)));
          expect(angle * (axis[0] * -vy + axis[1] * vx)).toBeGreaterThan(0);
        });
      }
    }
  });

  it("is the same every time for the same random numbers", () => {
    expect(randomDie(3, 5, 1, THROWS.city, sequence(42))).toEqual(randomDie(3, 5, 1, THROWS.city, sequence(42)));
  });
});

describe("both dice", () => {
  it("move each their own way: the first lands on the left, the second on the right", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const [first, second] = randomTumble([1, 1], [6, 6], THROWS.city, sequence(seed));
      expect(first.frames).not.toEqual(second.frames);
      const landing = (die: DieTumble) => die.frames.find((frame) => frame.at > die.ms * THROWS.city.air)!;
      expect(landing(first).x).toBeLessThan(0);
      expect(landing(second).x).toBeGreaterThan(0);
    }
  });

  it("wait for the slower one", () => {
    const tumble = randomTumble([2, 3], [4, 5], undefined, sequence(7));
    expect(tumbleMs(tumble)).toBe(Math.max(tumble[0].ms, tumble[1].ms));
    expect([tumble[0].from, tumble[0].to, tumble[1].from, tumble[1].to]).toEqual([2, 4, 3, 5]);
  });

  it("are thrown each theme's way: Model city's toy block squashes as it lands", () => {
    expect(Object.keys(THROWS).sort()).toEqual(THEMES.map((theme) => theme.id).sort());
    const squash = (style: ThrowStyle) => Math.max(...randomDie(1, 2, 1, style, sequence(5)).frames.map((f) => f.squash));
    expect(squash(THROWS.city)).toBeGreaterThan(0.03);
    expect(squash({ ...THROWS.city, squash: 0 })).toBe(0);
  });

  it("Crownmere's old bone flies lower than any other theme's dice, bounces less often and never squashes", () => {
    const thrown = (style: ThrowStyle) => Array.from({ length: 30 }, (_, seed) => randomDie(1, 2, 1, style, sequence(seed + 1)));
    const height = (style: ThrowStyle) => Math.max(...thrown(style).flatMap((die) => die.frames.map((f) => f.z)));
    const bounces = (style: ThrowStyle) => Math.max(...thrown(style).map((die) => die.hits.length));
    for (const other of [THROWS.city, THROWS.lastEncore]) {
      expect(height(THROWS.kingdom)).toBeLessThan(height(other));
      expect(bounces(THROWS.kingdom)).toBeLessThan(bounces(other));
    }
    expect(thrown(THROWS.kingdom).every((die) => die.frames.every((f) => f.squash === 0))).toBe(true);
  });
});
