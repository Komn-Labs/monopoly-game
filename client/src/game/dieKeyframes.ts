/**
 * What a rolling die looks like at each frame of its movement (diceTumble.ts),
 * as keyframes for the browser's Web Animations (Dice.tsx plays them):
 *   - the cube: where it is and how it is turned;
 *   - the light on each face: a face turned away from the light is darker,
 *     and the face on top of a die lying still is not darkened at all, so
 *     the cube at rest looks just like the flat die;
 *   - two shadows on the table: the flat die's own shadow while it lies
 *     still (the theme's, from styles.css), and a soft one that grows paler,
 *     smaller and further off as the die goes higher.
 */
import { FACES, SIDE, axisAngle, faceDirection, type DieFrame, type DieTumble, type Turn, type Vec } from "./diceTumble.js";

/** The light comes from the top left, and from in front. */
const LIGHT: Vec = normalize([-0.3, -0.45, 1]);
/** How dark a face turned right away from the light gets. */
const MAX_SHADE = 0.55;
/** Above this height (em) the flat die's shadow is gone and only the soft one shows. */
const REST_HEIGHT = 0.25;

function normalize([x, y, z]: Vec): Vec {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

const em = (n: number) => `${round(n, 3)}em`;
const round = (n: number, places: number) => {
  const r = Number(n.toFixed(places));
  return Object.is(r, -0) ? 0 : r;
};
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** CSS `rotate3d` for a turn. */
export function rotate3d(turn: Turn): string {
  const { axis, angle } = axisAngle(turn);
  return `rotate3d(${axis.map((n) => round(n, 5)).join(", ")}, ${round(angle, 5)}rad)`;
}

/** The cube's transform: its centre is half a side below the top of the flat die. */
export function cubeTransform({ x, y, z, turn, squash }: Pick<DieFrame, "x" | "y" | "z" | "turn" | "squash">): string {
  const spread = round(1 + squash, 4);
  const flat = round(1 / (1 + squash), 4);
  return `translate3d(${em(x)}, ${em(y)}, ${em(z - SIDE / 2)}) scale3d(${spread}, ${spread}, ${flat}) ${rotate3d(turn)}`;
}

/** How dark a face is (0 to MAX_SHADE): 0 when it faces up, or more toward the light than that. */
export function shade(turn: Turn, face: number): number {
  const [x, y, z] = faceDirection(turn, face);
  const light = (x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]) / LIGHT[2];
  return round(MAX_SHADE * (1 - clamp(light, 0, 1)), 4);
}

/** How much of the flat die's own shadow shows: all of it on the table, none once it is a little way up. */
export const restShadow = (z: number) => round(clamp(1 - z / REST_HEIGHT, 0, 1), 4);

export interface DieKeyframes {
  cube: Keyframe[];
  /** The flat die's shadow, and the soft one. */
  rest: Keyframe[];
  cast: Keyframe[];
  /** The darkening of each face, by its number. */
  shades: Record<number, Keyframe[]>;
}

export function dieKeyframes({ ms, frames }: DieTumble): DieKeyframes {
  const offset = (frame: DieFrame) => round(frame.at / ms, 5);
  const shades: Record<number, Keyframe[]> = {};
  for (const face of FACES) shades[face] = frames.map((f) => ({ offset: offset(f), opacity: shade(f.turn, face) }));
  return {
    cube: frames.map((f) => ({ offset: offset(f), transform: cubeTransform(f) })),
    rest: frames.map((f) => ({ offset: offset(f), opacity: restShadow(f.z), transform: `translate(${em(f.x)}, ${em(f.y)})` })),
    cast: frames.map((f) => ({
      offset: offset(f),
      opacity: round((1 - restShadow(f.z)) * clamp(0.85 - 0.09 * f.z, 0.3, 0.85), 4),
      // Thrown by the light from the top left: further off down and right the higher it is, and smaller.
      transform: `translate(${em(f.x + 0.3 * f.z)}, ${em(f.y + 0.45 * f.z)}) scale(${round(1 - 0.04 * f.z, 4)})`,
    })),
    shades,
  };
}
