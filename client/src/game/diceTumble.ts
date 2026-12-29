/**
 * How each die moves in one roll, worked out before the roll starts.
 *
 * A roll is thrown, tumbles, lands, bounces and settles, like a real die:
 *   - It starts lying still on the number it showed before (the flat die).
 *   - In the air it turns at a steady speed about one axis, as a cube does in
 *     free flight. Each time it hits the table the axis and the speed change.
 *   - It never sinks into the table: when it touches it, it stands on a
 *     corner or an edge (`standingHeight`).
 *   - Once it has landed it rolls over an edge or two, rocks a little and
 *     comes to rest on the rolled number, in the place it started from, with
 *     its pips just as the flat die shows them. So the last frame is the flat
 *     die, and nothing jumps when the flat die takes its place.
 *
 * Only the end depends on the number: everything up to the last landing is
 * worked out without it, so the first part of a roll can't give it away.
 *
 * Each theme throws its own way (`THROWS`). The movement is only for show: the
 * number comes from the engine (`diceRolled`), and every random choice here
 * comes from the `random` function passed in, never from anywhere else.
 */
import type { ThemeId } from "@game/shared";

/** A die rolls for at least this long, and at most MAX_ROLL_MS. */
export const MIN_ROLL_MS = 1000;
export const MAX_ROLL_MS = 3000;

/** The side of a die, in em (`.die` in styles.css). */
export const SIDE = 6;
const HALF = SIDE / 2;

/** About this often a frame is worked out, and never turning more than this between two: the browser fills in between (`steady` in dieKeyframes.ts sees that it turns the short way). */
const FRAME_MS = 25;
const MAX_STEP = Math.PI / 6;

// ---------- Turns: unit quaternions, in the page's axes ----------
// x is right, y is down the screen, z comes out of the screen: up from the
// table, toward the player looking down on it. These are the axes of CSS
// transforms, and a turn here is CSS `rotate3d` with the same axis and angle.

export type Turn = readonly [w: number, x: number, y: number, z: number];
export type Vec = readonly [x: number, y: number, z: number];

export const X: Vec = [1, 0, 0];
export const Y: Vec = [0, 1, 0];
export const Z: Vec = [0, 0, 1];
const IDENTITY: Turn = [1, 0, 0, 0];

/** A turn of `radians` about `axis`, the way CSS `rotate3d` turns. */
export function turnAbout(axis: Vec, radians: number): Turn {
  const length = Math.hypot(...axis);
  const s = Math.sin(radians / 2) / length;
  return [Math.cos(radians / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}

/** Turn `b`, then turn `a` (as CSS `transform: a b` does). */
export function combine(a: Turn, b: Turn): Turn {
  const [aw, ax, ay, az] = a;
  const [bw, bx, by, bz] = b;
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export const inverse = ([w, x, y, z]: Turn): Turn => [w, -x, -y, -z];

/** Where `turn` takes the direction `v`. */
export function turnVector([w, x, y, z]: Turn, v: Vec): Vec {
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** The axis and the angle (0 to π) of a turn. */
export function axisAngle(turn: Turn): { axis: Vec; angle: number } {
  const [w, x, y, z] = turn[0] < 0 ? turn.map((n) => -n) : turn;
  const s = Math.hypot(x!, y!, z!);
  if (s < 1e-9) return { axis: Z, angle: 0 };
  return { axis: [x! / s, y! / s, z! / s], angle: 2 * Math.atan2(s, w!) };
}

/** Whether two turns leave a die the same way round (to within `tolerance`, about a degree by default). */
export function sameTurn(a: Turn, b: Turn, tolerance = 1e-4): boolean {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  return Math.abs(dot) > 1 - tolerance;
}

// ---------- The die ----------

/**
 * How each face sits on the cube (Dice.tsx places them so): turned this way,
 * then pushed out by half a side. Opposite faces add up to 7.
 */
export const FACE_TURNS: Readonly<Record<number, Turn>> = {
  1: IDENTITY,
  2: turnAbout(Y, Math.PI / 2),
  3: turnAbout(X, Math.PI / 2),
  4: turnAbout(X, -Math.PI / 2),
  5: turnAbout(Y, -Math.PI / 2),
  6: turnAbout(Y, Math.PI),
};

export const FACES = [1, 2, 3, 4, 5, 6] as const;

/** The turn that leaves `value` on top, with its pips just as the flat die shows them. */
export const restingTurn = (value: number): Turn => inverse(FACE_TURNS[value] ?? IDENTITY);

/** Which way a face points when the die is turned `turn`. */
export const faceDirection = (turn: Turn, face: number): Vec => turnVector(combine(turn, FACE_TURNS[face]!), Z);

/** The face on top. */
export function faceUp(turn: Turn): number {
  return FACES.reduce((best, face) => (faceDirection(turn, face)[2] > faceDirection(turn, best)[2] ? face : best));
}

/**
 * Quarter turns about the vertical that leave a face looking the same: any
 * for 1, 4 and 5, a half turn for 2, 3 and 6 (their pips run corner to corner,
 * or in two columns).
 */
const LOOKS_THE_SAME: Readonly<Record<number, number[]>> = { 1: [0, 1, 2, 3], 2: [0, 2], 3: [0, 2], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3], 6: [0, 2] };

/** Every turn that leaves `value` on top looking just as the flat die shows it. */
export const restingTurns = (value: number): Turn[] =>
  (LOOKS_THE_SAME[value] ?? [0]).map((quarters) => combine(turnAbout(Z, (quarters * Math.PI) / 2), restingTurn(value)));

/** Whether the die lies just as the flat die showing `value` does: that face on top, its pips the same. */
export const liesAs = (turn: Turn, value: number) => restingTurns(value).some((rest) => sameTurn(turn, rest));

/**
 * How far the centre is above where it is when the die lies flat, when it
 * stands on the table turned `turn`: 0 on a face, most on a corner.
 */
export function standingHeight(turn: Turn): number {
  const reach = [X, Y, Z].reduce((sum, axis) => sum + Math.abs(turnVector(turn, axis)[2]), 0);
  return HALF * (reach - 1);
}

// ---------- How each theme throws ----------

export interface ThrowStyle {
  /** How high the first hop goes, in em (the centre, above the table): lowest and highest. */
  lift: [number, number];
  /** Turns a second in the first hop; each hop after a bounce keeps `spinKept` of it. */
  spin: number;
  spinKept: number;
  /** Hops in all: the throw, then one after each bounce. Each is `bounce` times as high as the last. */
  hops: number;
  bounce: number;
  /** The share of the roll in the air and rolling over edges; the rest is rocking to a stop. */
  air: number;
  roll: number;
  /** Edges it rolls over once it has landed, fewest and most (1 or 2): of those, the ways that fit the landing best. */
  edges: [number, number];
  /** How far it rocks onto an edge as it stops, in degrees. */
  rock: number;
  /** How much it spreads as it hits the table (0 for a hard die): a toy's squash. */
  squash: number;
}

/**
 * Model city: a chunky toy block, lobbed low and spinning slowly; it squashes
 * each time it lands, bounces
 * three times, and rocks further as it stops.
 *
 * Last Encore: hard metal, thrown higher and spinning faster; it doesn't give
 * when it lands, bounces less each time and stops short.
 *
 * Crownmere: heavy old bone, thrown low; it turns slowly, bounces little and stops hard.
 */
export const THROWS: Readonly<Record<ThemeId, ThrowStyle>> = {
  city: { lift: [1.5, 2.0], spin: 1.5, spinKept: 0.5, hops: 4, bounce: 0.45, air: 0.54, roll: 0.32, edges: [1, 2], rock: 10, squash: 0.09 },
  lastEncore: { lift: [2.0, 2.6], spin: 1.9, spinKept: 0.5, hops: 4, bounce: 0.36, air: 0.56, roll: 0.34, edges: [1, 2], rock: 4, squash: 0 },
  kingdom: { lift: [1.2, 1.6], spin: 1.2, spinKept: 0.45, hops: 3, bounce: 0.34, air: 0.52, roll: 0.36, edges: [1, 2], rock: 3, squash: 0 },
};

// ---------- One roll ----------

/** Where a die is at one moment of the roll. */
export interface DieFrame {
  /** Milliseconds from the start. */
  at: number;
  /** How far the centre is from where the die lies still, in em: right, down the screen, and up from the table. */
  x: number;
  y: number;
  z: number;
  turn: Turn;
  /** How much it is spread by hitting the table: 0 most of the time. */
  squash: number;
}

export interface DieTumble {
  ms: number;
  /** The number it shows as it starts, and the one it ends on. */
  from: number;
  to: number;
  frames: DieFrame[];
  /** When it hits the table, in ms: at the end of each hop. */
  hits: number[];
  /** When it drops onto its next face after rolling over an edge, in ms. */
  drops: number[];
}

export type Tumble = [DieTumble, DieTumble];

/** An edge to roll over, once landed: which way it goes on the screen. */
type Edge = "left" | "right" | "up" | "down";

/** The turn of rolling over an edge by `radians`, and the direction the die moves. */
function edgeRoll(edge: Edge, radians: number): Turn {
  switch (edge) {
    case "right":
      return turnAbout(Y, radians);
    case "left":
      return turnAbout(Y, -radians);
    case "down":
      return turnAbout(X, -radians);
    case "up":
      return turnAbout(X, radians);
  }
}

const EDGE_DIRECTION: Record<Edge, [number, number]> = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };

/**
 * Up and down the screen a die rolls a shorter way than its side, so it stays
 * clear of the line above and the button below; across, a whole side.
 */
const travel = (edge: Edge) => (edge === "up" || edge === "down" ? 0.5 : 1);

/** How far along its way the centre has gone, as a share of a side, after tipping `radians` over an edge. */
const tipped = (radians: number) => (HALF + (SIDE / Math.SQRT2) * Math.cos((3 * Math.PI) / 4 - radians)) / SIDE;

/**
 * One die's roll, from `from` to `to`. `side` is -1 for the first die, which
 * lands to the left and rolls back right into its place, and 1 for the second.
 */
export function randomDie(
  from: number,
  to: number,
  side: -1 | 1,
  style: ThrowStyle = THROWS.city,
  random: () => number = Math.random,
): DieTumble {
  // Every draw happens whatever the numbers are, in the same order, and the
  // number is only used for the last hop and after: so the movement up to the
  // last bounce is the same whatever it is.
  const ms = Math.round(MIN_ROLL_MS + random() * (MAX_ROLL_MS - MIN_ROLL_MS));
  const lift = style.lift[0] + random() * (style.lift[1] - style.lift[0]);
  const spin = style.spin * (0.85 + 0.3 * random());
  const across: Edge = side < 0 ? "right" : "left";
  const out = -EDGE_DIRECTION[across][0] * SIDE;

  // The hops: each lower than the last, and as long as a fall from that height takes.
  const heights = Array.from({ length: style.hops }, (_, hop) => lift * style.bounce ** hop);
  const rootSum = heights.reduce((sum, h) => sum + Math.sqrt(h), 0);
  const hopMs = heights.map((h) => (Math.sqrt(h) / rootSum) * style.air * ms);
  // Where it hits the table between hops: further out each time, a little to one side or the other.
  const wander = heights.map(() => (random() - 0.5) * 1.2);
  // How it spins in each hop: about an axis of its own, near the table's plane
  // so it tumbles over rather than spinning flat, either way round, and
  // slower after each bounce. A hop's turn is its spin times its time.
  const axes = heights.map(() => tumblingAxis(random));
  const spins = hopMs.map((duration, hop) => (random() < 0.5 ? -1 : 1) * spin * style.spinKept ** hop * 2 * Math.PI * (duration / 1000));
  const rock = ((style.rock * (0.6 + 0.4 * random())) / 180) * Math.PI;

  const goals: Turn[] = [];
  let lying = restingTurn(from);
  for (let hop = 0; hop < style.hops - 1; hop++) {
    lying = combine(turnAbout(axes[hop]!, spins[hop]!), lying);
    goals.push(lying);
  }

  // From here on the number matters. Of the ways to roll back into place and
  // end on it, the one whose landing is nearest to how the die lies before
  // its last hop, so that small hop turns it as little as can be.
  const choice = landingFor(to, across, style.edges, lying);
  goals.push(choice.landed);
  const { edges, end } = choice;
  const landing: [number, number] = [0, 0];
  for (const edge of edges) {
    landing[0] -= EDGE_DIRECTION[edge][0] * SIDE * travel(edge);
    landing[1] -= EDGE_DIRECTION[edge][1] * SIDE * travel(edge);
  }
  let elapsed = 0;
  const bouncePoints = hopMs.map((duration, hop): [number, number] => {
    elapsed += duration;
    if (hop === style.hops - 1) return landing;
    const share = elapsed / (style.air * ms);
    return [out * share, wander[hop]! * (1 - share)];
  });

  const frames: DieFrame[] = [];
  const hits: number[] = [];
  const drops: number[] = [];
  let clock = 0;
  /** Works out a stretch of the roll: a frame every FRAME_MS or so, and more if it turns fast. */
  const stretch = (duration: number, radians: number, frame: (u: number, msIn: number) => Omit<DieFrame, "at">) => {
    const count = Math.max(2, Math.ceil(duration / FRAME_MS), Math.ceil(Math.abs(radians) / MAX_STEP));
    for (let i = frames.length === 0 ? 0 : 1; i <= count; i++) {
      const u = i / count;
      frames.push({ at: clock + u * duration, ...frame(u, u * duration) });
    }
    clock += duration;
  };
  /** Spread as it hits the table, going away over a few frames. */
  const squashAfterHit = (strength: number, msIn: number) => style.squash * strength * Math.max(0, 1 - msIn / 90);

  // In the air.
  let turn = restingTurn(from);
  let at: [number, number] = [0, 0];
  for (let hop = 0; hop < style.hops; hop++) {
    const start = turn;
    const goal = goals[hop]!;
    let turnAxis = axes[hop]!;
    let turned = spins[hop]!;
    if (hop === style.hops - 1) {
      // The last hop turns onto the landing, with whole turns added as near its spin as can be.
      const { axis, angle } = axisAngle(combine(goal, inverse(start)));
      turned = turnsAbout(angle, Math.abs(spins[hop]!), spins[hop]! < 0);
      if (angle > 1e-6) turnAxis = axis;
    }
    const [fromX, fromY] = at;
    const [toX, toY] = bouncePoints[hop]!;
    const fromHeight = standingHeight(start);
    const toHeight = standingHeight(goal);
    // High enough to be clear of the table through the middle of the hop, however it turns.
    const lifted = (u: number) => combine(turnAbout(turnAxis, turned * u), start);
    const margin = Math.min(0.15, heights[hop]! / 2);
    const needed = [0.35, 0.5, 0.65].map(
      (u) => (standingHeight(lifted(u)) + margin - (fromHeight + (toHeight - fromHeight) * u)) / (4 * u * (1 - u)),
    );
    const height = Math.max(heights[hop]!, ...needed);
    // A bounce hits as hard as the hop before it fell: the first hop is a throw, not a hit.
    const hit = hop === 0 ? 0 : Math.sqrt(heights[hop - 1]! / lift);
    stretch(hopMs[hop]!, turned, (u, msIn) => {
      const now = u === 1 ? goal : lifted(u);
      const flight = fromHeight + (toHeight - fromHeight) * u + 4 * height * u * (1 - u);
      return {
        x: fromX + (toX - fromX) * u,
        y: fromY + (toY - fromY) * u,
        // It may catch a corner on the table as it leaves or nears it, but never goes through it.
        z: Math.max(flight, standingHeight(now)),
        turn: now,
        squash: squashAfterHit(hit, msIn),
      };
    });
    hits.push(clock);
    turn = goal;
    at = [toX, toY];
  }

  // Rolling over the edges, each slower than the last: it slows as it climbs onto the edge and drops onto the next face.
  const rollMs = style.roll * ms;
  const shares = edges.length === 1 ? [1] : [0.42, 0.58];
  const landingHit = Math.sqrt(heights[style.hops - 1]! / lift);
  edges.forEach((edge, i) => {
    const start = turn;
    const [startX, startY] = at;
    const [dx, dy] = EDGE_DIRECTION[edge];
    const way = SIDE * travel(edge);
    stretch(rollMs * shares[i]!, Math.PI / 2, (u, msIn) => {
      const angle = (Math.PI / 2) * (u + (0.5 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI));
      const now = combine(edgeRoll(edge, angle), start);
      const along = tipped(angle) * way;
      return {
        x: startX + dx * along,
        y: startY + dy * along,
        z: standingHeight(now),
        turn: now,
        squash: i === 0 ? squashAfterHit(landingHit, msIn) : 0,
      };
    });
    drops.push(clock);
    turn = combine(edgeRoll(edge, Math.PI / 2), start);
    at = [startX + dx * way, startY + dy * way];
  });

  // Rocking onto its leading edge and back, twice, smaller each time.
  const lastEdge = edges[edges.length - 1]!;
  const [dx, dy] = EDGE_DIRECTION[lastEdge];
  stretch(ms - clock, rock, (u) => {
    const angle = rock * Math.abs(Math.sin(2 * Math.PI * u)) * (1 - u) ** 1.5;
    const now = combine(edgeRoll(lastEdge, angle), end);
    const along = tipped(angle) * SIDE * travel(lastEdge);
    return { x: dx * along, y: dy * along, z: standingHeight(now), turn: now, squash: 0 };
  });

  // Exactly at rest at both ends, whatever rounding there was on the way.
  frames[0] = { at: 0, x: 0, y: 0, z: 0, turn: restingTurn(from), squash: 0 };
  frames[frames.length - 1] = { at: ms, x: 0, y: 0, z: 0, turn: end, squash: 0 };
  return { ms, from, to, frames, hits, drops };
}

/**
 * How to come to rest on `to` after landing: the edges to roll over (back
 * across into place, and maybe up or down first or after), the turn it ends
 * on, and the turn it must land on for that. Of all of them, the one landing
 * nearest to `lying`.
 */
function landingFor(to: number, across: Edge, [fewest, most]: [number, number], lying: Turn): { edges: Edge[]; end: Turn; landed: Turn } {
  const ways: Edge[][] = [];
  if (fewest <= 1) ways.push([across]);
  if (most >= 2) ways.push(["up", across], ["down", across], [across, "up"], [across, "down"]);
  let best: { edges: Edge[]; end: Turn; landed: Turn; angle: number } | undefined;
  for (const edges of ways) {
    for (const end of restingTurns(to)) {
      let landed = end;
      for (const edge of [...edges].reverse()) landed = combine(inverse(edgeRoll(edge, Math.PI / 2)), landed);
      const angle = axisAngle(combine(landed, inverse(lying))).angle;
      if (!best || angle < best.angle - 1e-9) best = { edges, end, landed, angle };
    }
  }
  return best!;
}


/** A random axis within about 17° of the table's plane: spinning about it, a die tumbles over. */
function tumblingAxis(random: () => number): Vec {
  const around = 2 * Math.PI * random();
  const up = (random() - 0.5) * 0.6;
  const flat = Math.sqrt(1 - up * up);
  return [flat * Math.cos(around), flat * Math.sin(around), up];
}

/**
 * How far to turn, in radians, to get from one way round to another that is
 * `angle` away: that angle or the other way round, plus whole turns, as near
 * as can be to `wanted`. `backward` breaks a tie.
 */
function turnsAbout(angle: number, wanted: number, backward: boolean): number {
  const full = 2 * Math.PI;
  const forward = angle + full * Math.max(0, Math.round((wanted - angle) / full));
  const backwardTurn = angle - full * Math.max(1, Math.round((wanted + angle) / full));
  const forwardMiss = Math.abs(forward - wanted);
  const backwardMiss = Math.abs(-backwardTurn - wanted);
  if (Math.abs(forwardMiss - backwardMiss) < 0.3) return backward ? backwardTurn : forward;
  return forwardMiss < backwardMiss ? forward : backwardTurn;
}

/**
 * Both dice for one roll, from the numbers they show now to the rolled ones,
 * thrown the theme's way. They never move the same way: the first lands to
 * the left and rolls back right, the second the other way round.
 */
export function randomTumble(
  from: readonly [number, number],
  to: readonly [number, number],
  style: ThrowStyle = THROWS.city,
  random: () => number = Math.random,
): Tumble {
  return [randomDie(from[0], to[0], -1, style, random), randomDie(from[1], to[1], 1, style, random)];
}

/** How long until both dice have stopped. */
export const tumbleMs = (tumble: Tumble) => Math.max(tumble[0].ms, tumble[1].ms);
