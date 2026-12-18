/** The dice lie flat while still, and roll as cubes that start and end looking just like the flat dice. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dice, rollToShow } from "./Dice.js";
import { FACES, THROWS, combine, restingTurn, randomTumble, turnAbout, Y, type DieTumble } from "./diceTumble.js";
import { cubeTransform, dieKeyframes, restShadow, rotate3d, shade } from "./dieKeyframes.js";

/** A repeatable stand-in for Math.random. */
function sequence(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

const count = (html: string, part: string) => html.split(part).length - 1;
/** The cube transform of a die lying still, its top where the flat die's is. */
const REST = "translate3d(0em, 0em, -3em) scale3d(1, 1, 1)";

describe("the dice", () => {
  it("lie flat while still: one side each, with its value", () => {
    const html = renderToStaticMarkup(<Dice dice={[3, 5]} tumble={null} />);
    expect(html).toContain("Die showing 3");
    expect(html).toContain("Die showing 5");
    expect(count(html, 'class="pip"')).toBe(8);
    expect(html).not.toContain("die__face");
    expect(html).not.toContain("die--rolling");
  });

  it("are cubes while rolling, and don't say the number until they stop", () => {
    const tumble = randomTumble([2, 3], [4, 6], THROWS.general, sequence(1));
    const html = renderToStaticMarkup(<Dice dice={[4, 6]} tumble={tumble} />);
    expect(count(html, "die--rolling")).toBe(2);
    expect(count(html, "die__face ")).toBe(12);
    expect(count(html, 'class="pip"')).toBe(42);
    expect(count(html, "Die rolling")).toBe(2);
    expect(html).not.toContain("Die showing");
  });

  it("start rolling from the number each die showed, lying just as the flat die did", () => {
    const tumble = randomTumble([2, 3], [4, 6], THROWS.city, sequence(2));
    const html = renderToStaticMarkup(<Dice dice={[4, 6]} tumble={tumble} />);
    // Drawn at the first frame: the old number on top, nothing moved, the flat die's shadow.
    expect(html).toContain(`transform:${cubeTransform(tumble[0].frames[0]!)}`);
    expect(cubeTransform(tumble[0].frames[0]!)).toBe(cubeTransform({ x: 0, y: 0, z: 0, turn: restingTurn(2), squash: 0 }));
    expect(count(html, 'class="die__rest" style="opacity:1"')).toBe(2);
    expect(count(html, 'class="die__cast" style="opacity:0"')).toBe(2);
  });
});

describe("the roll a die shows", () => {
  const [roll] = randomTumble([2, 3], [4, 6], THROWS.general, sequence(3));
  const [next] = randomTumble([4, 6], [1, 1], THROWS.general, sequence(4));

  it("is the one it is told of, and goes on to its end if the game moves on first", () => {
    expect(rollToShow(undefined, undefined, 4)).toBeUndefined();
    expect(rollToShow(undefined, roll, 4)).toBe(roll);
    expect(rollToShow(roll, undefined, 4)).toBe(roll);
    expect(rollToShow(roll, next, 1)).toBe(next);
  });

  it("is dropped if the die must show another number (a new game, say)", () => {
    expect(rollToShow(roll, undefined, 1)).toBeUndefined();
  });
});

describe("a rolling die's keyframes", () => {
  const rolls: DieTumble[] = [];
  for (const [, style] of Object.entries(THROWS)) {
    for (const from of FACES) for (const to of FACES) rolls.push(randomTumble([from, to], [to, from], style, sequence(from * 6 + to))[0]);
  }

  it("follow the movement frame by frame, from the start to the end", () => {
    for (const die of rolls) {
      const keyframes = dieKeyframes(die);
      for (const list of [keyframes.cube, keyframes.rest, keyframes.cast, ...Object.values(keyframes.shades)]) {
        expect(list).toHaveLength(die.frames.length);
        expect(list[0]!.offset).toBe(0);
        expect(list.at(-1)!.offset).toBe(1);
        list.slice(1).forEach((frame, i) => expect(frame.offset!).toBeGreaterThanOrEqual(list[i]!.offset!));
      }
    }
  });

  it("never turn the long way round between two frames, in any browser", () => {
    /** The turn as a browser reads it: a quaternion, whose sign says which way round it goes. */
    const read = (transform: unknown) => {
      const [x, y, z, angle] = /rotate3d\((.*), (.*), (.*), (.*)rad\)/.exec(String(transform))!.slice(1).map(Number) as [number, number, number, number];
      const s = Math.sin(angle / 2);
      return [Math.cos(angle / 2), x * s, y * s, z * s];
    };
    for (const die of rolls) {
      const turns = dieKeyframes(die).cube.map((frame) => read(frame.transform));
      // At most 30° apart (MAX_STEP), the way they are written.
      for (let i = 1; i < turns.length; i++) {
        const dot = turns[i]!.reduce((sum, n, j) => sum + n * turns[i - 1]![j]!, 0);
        expect(dot).toBeGreaterThan(Math.cos(Math.PI / 12) - 1e-3);
      }
    }
  });

  it("write a turn and its negative as the two ways round", () => {
    expect(rotate3d(turnAbout(Y, 1))).toBe("rotate3d(0, 1, 0, 1rad)");
    expect(rotate3d(turnAbout(Y, 1 - 2 * Math.PI))).toBe("rotate3d(0, -1, 0, 5.28319rad)");
  });

  it("start and end looking just like the flat die: unmoved, its shadow, the top face fully lit", () => {
    for (const die of rolls) {
      const keyframes = dieKeyframes(die);
      for (const [at, value] of [[0, die.from], [die.frames.length - 1, die.to]] as const) {
        expect(keyframes.cube[at]!.transform).toMatch(new RegExp(`^${REST.replace(/[()]/g, "\\$&")} rotate3d`));
        expect(keyframes.rest[at]!.opacity).toBe(1);
        expect(keyframes.cast[at]!.opacity).toBe(0);
        expect(keyframes.shades[value]![at]!.opacity).toBe(0);
        // The sides are darker, so the edges of the cube show as it turns.
        for (const face of FACES.filter((f) => f !== value && f !== 7 - value)) expect(keyframes.shades[face]![at]!.opacity).toBeGreaterThan(0);
      }
    }
  });

  it("show the die's own shadow only on the table, and a soft one further off and paler the higher it goes", () => {
    expect(restShadow(0)).toBe(1);
    expect(restShadow(0.1)).toBeGreaterThan(0);
    expect(restShadow(1)).toBe(0);
    const die = rolls[0]!;
    const keyframes = dieKeyframes(die);
    const highest = die.frames.reduce((best, frame, i) => (frame.z > die.frames[best]!.z ? i : best), 0);
    expect(keyframes.rest[highest]!.opacity).toBe(0);
    expect(Number(keyframes.cast[highest]!.opacity)).toBeGreaterThan(0.2);
    const [dx] = /translate\(([-\d.]+)em/.exec(String(keyframes.cast[highest]!.transform))!.slice(1).map(Number);
    expect(dx!).toBeGreaterThan(die.frames[highest]!.x);
  });

  it("light a face by how it faces the light, which comes from the top left", () => {
    const still = restingTurn(1);
    expect(shade(still, 1)).toBe(0); // on top
    expect(shade(combine(turnAbout(Y, -0.3), still), 1)).toBe(0); // leaning toward the light: still fully lit
    // Of the sides, the left (5) faces the light more than the right (2), and the top of the screen (3) more than the bottom (4).
    expect(shade(still, 5)).toBeLessThan(shade(still, 2));
    expect(shade(still, 3)).toBeLessThan(shade(still, 4));
  });
});
