/**
 * The game's sounds: what each one is made of, and which event makes which.
 * Pure data and rules, no browser: `sound.ts` plays them.
 *
 * They are short and quiet, and only for what a player would want to notice.
 * On one screen every player hears the same; online a screen is silent about
 * other players' money, turns and offers, so a sound there means "this is
 * yours". The board's own sounds (a tile bought, a card, the jail) are for all.
 */
import type { GameEvent, PlayerId } from "@game/shared";
import { actsAs, type Viewer } from "./viewer.js";

export type SoundName =
  | "step"
  | "stomp"
  | "creep1"
  | "creep2"
  | "creep3"
  | "creep4"
  | "creepStart"
  | "turn"
  | "gain"
  | "pay"
  | "owe"
  | "buy"
  | "build"
  | "card"
  | "auction"
  | "bid"
  | "tick"
  | "sold"
  | "offer"
  | "deal"
  | "noDeal"
  | "jail"
  | "tramp"
  | "chains"
  | "shackles"
  | "toll"
  | "free"
  | "out"
  | "win";

/** One piece of a sound: a note, or a puff of noise through a filter. Times in seconds. */
export interface SoundPart {
  /** When it starts, after the start of the sound. */
  at: number;
  length: number;
  /** How loud at its loudest, 0 to 1. */
  volume: number;
  /** A note's shape; "noise" is a puff of noise around `pitch`. */
  kind: "sine" | "triangle" | "noise";
  /** In Hz. */
  pitch: number;
  /** The pitch it slides to by its end. */
  slideTo?: number;
}

const note = (pitch: number, at: number, length: number, volume: number): SoundPart => ({ kind: "triangle", pitch, at, length, volume });
/** A struck bell or coin: the note and a fainter one above it that isn't in tune with it, as metal has. */
const clink = (pitch: number, at: number, length: number, volume: number): SoundPart[] => [
  { kind: "sine", pitch, at, length, volume },
  { kind: "sine", pitch: pitch * 2.76, at, length: length * 0.5, volume: volume * 0.35 },
];
/** Wood on wood: a click and a short low body under it. */
const knock = (pitch: number, at: number, volume: number): SoundPart[] => [
  { kind: "noise", pitch: pitch * 7, at, length: 0.03, volume: volume * 0.9 },
  { kind: "triangle", pitch, slideTo: pitch * 0.7, at, length: 0.09, volume },
];

/**
 * A spy's step on tiptoe (Vesper): a soft plucked bass note, the octave under it, and the tick of a heel.
 * One note a tile, so that her steps play a creeping tune.
 */
const creep = (pitch: number): SoundPart[] => [
  { kind: "triangle", pitch, slideTo: pitch * 0.97, at: 0, length: 0.3, volume: 0.13 },
  { kind: "sine", pitch: pitch / 2, at: 0, length: 0.34, volume: 0.1 },
  { kind: "noise", pitch: 3600, at: 0, length: 0.02, volume: 0.035 },
];

export const SOUNDS: Readonly<Record<SoundName, readonly SoundPart[]>> = {
  // One for every tile of a move, so the quietest of all.
  step: [
    { kind: "noise", pitch: 900, at: 0, length: 0.035, volume: 0.05 },
    { kind: "sine", pitch: 210, slideTo: 150, at: 0, length: 0.05, volume: 0.05 },
  ],
  // A giant's step (Vaultor), loud (the owner): a low thud, a knock that small speakers can play too, and grit.
  stomp: [
    { kind: "noise", pitch: 420, at: 0, length: 0.06, volume: 0.14 },
    { kind: "triangle", pitch: 170, slideTo: 85, at: 0, length: 0.14, volume: 0.18 },
    { kind: "sine", pitch: 105, slideTo: 50, at: 0, length: 0.22, volume: 0.2 },
  ],
  // Vesper's steps, a creeping spy tune in E minor, over and over (the owner: a spy, a bad feeling): E, G,
  // then the B flat a tritone over E that sounds wrong, and the A under it.
  creep1: creep(164.8),
  creep2: creep(196),
  creep3: creep(233.1),
  creep4: creep(220),
  // As she sets off, a bad feeling: two low notes a semitone apart, the tritone over them, and a cold breath.
  creepStart: [
    { kind: "sine", pitch: 82.4, at: 0, length: 1, volume: 0.09 },
    { kind: "sine", pitch: 87.3, at: 0, length: 1, volume: 0.08 },
    { kind: "triangle", pitch: 164.8, at: 0.02, length: 0.8, volume: 0.04 },
    { kind: "triangle", pitch: 233.1, at: 0.04, length: 0.8, volume: 0.035 },
    { kind: "noise", pitch: 5200, slideTo: 1800, at: 0, length: 0.7, volume: 0.03 },
  ],
  turn: [note(587, 0, 0.22, 0.08), note(880, 0.13, 0.4, 0.08)],
  gain: [...clink(1319, 0, 0.16, 0.05), ...clink(1760, 0.08, 0.35, 0.06)],
  pay: [...clink(1175, 0, 0.14, 0.05), ...clink(880, 0.08, 0.28, 0.05)],
  owe: [note(247, 0, 0.2, 0.1), note(208, 0.18, 0.4, 0.1)],
  // A drawer, then its bell.
  buy: [
    ...knock(190, 0, 0.11),
    ...clink(1568, 0.09, 0.5, 0.06),
  ],
  build: [...knock(330, 0, 0.12), ...knock(330, 0.15, 0.1), ...knock(390, 0.3, 0.13)],
  // Paper: noise sliding up, as a card is turned.
  card: [
    { kind: "noise", pitch: 1400, slideTo: 4200, at: 0, length: 0.18, volume: 0.2 },
    { kind: "noise", pitch: 2600, at: 0.16, length: 0.05, volume: 0.18 },
  ],
  auction: knock(240, 0, 0.16),
  bid: [note(784, 0, 0.07, 0.07), note(988, 0.06, 0.12, 0.07)],
  tick: [{ kind: "triangle", pitch: 1046, at: 0, length: 0.06, volume: 0.08 }],
  sold: [...knock(240, 0, 0.16), ...knock(220, 0.2, 0.19)],
  offer: [note(659, 0, 0.14, 0.07), note(784, 0.11, 0.14, 0.07), note(659, 0.22, 0.3, 0.06)],
  deal: [note(523, 0, 0.3, 0.06), note(659, 0.09, 0.3, 0.06), note(784, 0.18, 0.4, 0.06)],
  noDeal: [note(392, 0, 0.14, 0.07), note(330, 0.12, 0.28, 0.07)],
  // The bars shut: a blow, and iron ringing after it.
  jail: [
    { kind: "noise", pitch: 700, at: 0, length: 0.12, volume: 0.2 },
    { kind: "triangle", pitch: 130, slideTo: 90, at: 0, length: 0.25, volume: 0.16 },
    ...clink(415, 0, 0.7, 0.06),
    ...clink(587, 0.01, 0.5, 0.04),
  ],
  // The jailer (Crownmere): his heavy step on stone with the rings of his mail …
  tramp: [
    { kind: "noise", pitch: 300, at: 0, length: 0.09, volume: 0.16 },
    { kind: "triangle", pitch: 125, slideTo: 62, at: 0, length: 0.17, volume: 0.17 },
    { kind: "noise", pitch: 5200, at: 0.02, length: 0.05, volume: 0.025 },
  ],
  // … the chain dragged behind him, a few links at a time …
  chains: [0, 0.045, 0.1, 0.14].flatMap((at, i) => clink([2350, 2790, 2110, 2560][i]!, at, 0.07, 0.022)),
  // … the shackles closing, one and then the other …
  shackles: [
    { kind: "noise", pitch: 2100, at: 0, length: 0.05, volume: 0.2 },
    ...clink(740, 0, 0.35, 0.07),
    { kind: "noise", pitch: 2500, at: 0.26, length: 0.05, volume: 0.2 },
    ...clink(880, 0.26, 0.45, 0.07),
  ],
  // … and a low bell, far away.
  toll: [
    { kind: "sine", pitch: 98, at: 0, length: 1.1, volume: 0.1 },
    { kind: "sine", pitch: 196, at: 0, length: 1, volume: 0.06 },
    { kind: "sine", pitch: 233, at: 0, length: 0.8, volume: 0.035 },
    { kind: "sine", pitch: 392, at: 0, length: 0.5, volume: 0.02 },
  ],
  // A key turned twice.
  free: [
    { kind: "noise", pitch: 3200, at: 0, length: 0.03, volume: 0.1 },
    { kind: "noise", pitch: 2400, at: 0.11, length: 0.04, volume: 0.12 },
    ...clink(988, 0.2, 0.4, 0.05),
  ],
  out: [note(440, 0, 0.22, 0.08), note(370, 0.18, 0.22, 0.08), note(294, 0.36, 0.6, 0.08)],
  // C, E, G, then a longer high C.
  win: [note(523, 0, 0.16, 0.09), note(659, 0.14, 0.16, 0.09), note(784, 0.28, 0.16, 0.09), note(1047, 0.42, 0.6, 0.09)],
};

/** A die touching the table: `strength` is 1 for the hardest blow, `pitch` makes the two dice differ. */
export function dieKnock(strength: number, pitch: number): SoundPart[] {
  return [
    { kind: "noise", pitch: 3000 * pitch, at: 0, length: 0.025, volume: 0.16 * strength },
    { kind: "triangle", pitch: 480 * pitch, slideTo: 330 * pitch, at: 0, length: 0.06, volume: 0.13 * strength },
  ];
}

/**
 * What a player is called back with while they look at another tab or app: the game waits for them. The rest of
 * the sounds go with what is seen, and nothing is seen then.
 */
export function callOf(events: readonly GameEvent[], me: Viewer): SoundName | null {
  return events.map((event) => soundOf(event, me)).filter((sound) => sound === "turn" || sound === "offer").at(-1) ?? null;
}

/**
 * The sound an event makes on the screen of `me`, or null. The dice, the steps
 * of a move and the winning tune are not here: they follow the animation
 * (`usePlayback.ts`), not the event.
 */
export function soundOf(event: GameEvent, me: Viewer): SoundName | null {
  const mine = (id: PlayerId) => actsAs(me, id);
  switch (event.type) {
    case "turnStarted":
      return mine(event.playerId) ? "turn" : null;
    case "payment":
      return paymentSound(event, me);
    case "debtOwed":
      return mine(event.from) ? "owe" : null;
    case "bought":
      return "buy";
    case "built":
      return "build";
    case "drewCard":
      return "card";
    case "auctionStarted":
    case "auctionUnsold":
      return "auction";
    case "bidPlaced":
      return "bid";
    case "auctionWon":
      return "sold";
    case "tradeOffered":
    case "tradeCountered":
      return mine(event.to) ? "offer" : null;
    case "tradeAccepted":
      return mine(event.from) || mine(event.to) ? "deal" : null;
    case "tradeDeclined":
      return mine(event.from) ? "noDeal" : null;
    case "wentToJail":
      return "jail";
    case "leftJail":
      return "free";
    case "wentBankrupt":
    case "playerRemoved":
      return "out";
    // Only the player it is about, who may have looked away: it calls them back to their turn.
    case "kickOpened":
      return mine(event.playerId) ? "turn" : null;
    case "diceRolled":
    case "moved":
    case "gameOver":
    case "declined":
    case "tradeCancelled":
    case "soldBuilding": // its payment is heard
    case "mortgaged":
    case "unmortgaged":
    case "rentWaived":
    case "stayedInJail":
    case "wentOnHoliday":
    case "turnSkipped":
    case "kickClosed":
    case "kickVoted":
    case "turnLimitReached":
    case "onlyBotsLeft":
      return null;
  }
}

/** Money: what comes in, or what goes out. A payment that is part of something heard already is silent. */
function paymentSound(event: Extract<GameEvent, { type: "payment" }>, me: Viewer): SoundName | null {
  switch (event.reason) {
    case "purchase":
    case "auction":
    case "building":
    case "trade":
    case "bankruptcy":
      return null;
    default: {
      const fromPlayer = event.from !== "bank" && event.from !== "pot";
      // One screen: players paying each other is someone paying.
      if (me === null) return fromPlayer ? "pay" : "gain";
      if (event.from === me) return "pay";
      return event.to === me ? "gain" : null;
    }
  }
}

/** The same sound again within this long is left out: a card that everyone pays is one payment to the ear. */
export const SAME_GAP = 0.09;
/** Two different events at one moment are heard one after the other, this far apart… */
export const EVENT_GAP = 0.25;
/** …but not so late that the sound no longer belongs to anything. */
export const MAX_WAIT = 1;

/** Sounds that keep to their own moment, whatever else is heard: they follow something moving. */
const KEEPS_TIME: ReadonlySet<SoundName> = new Set(["step", "stomp", "creep1", "creep2", "creep3", "creep4", "creepStart", "tick", "win"]);

/**
 * When each sound may start, so that the events of one move, which the screen
 * plays in the same instant, don't all sound at once. Times in seconds.
 */
export class Spacing {
  private readonly last = new Map<SoundName, number>();
  private lastEvent = -Infinity;

  /** When to start `name`, wanted at `at`; null to leave it out. */
  place(name: SoundName, at: number): number | null {
    const last = this.last.get(name) ?? -Infinity;
    if (KEEPS_TIME.has(name)) {
      if (at - last < SAME_GAP) return null;
      this.last.set(name, at);
      return at;
    }
    // Asked for again while the first is still waiting or has only just begun.
    if (at - last < SAME_GAP) return null;
    const start = Math.max(at, this.lastEvent + EVENT_GAP);
    if (start - at > MAX_WAIT) return null;
    this.last.set(name, start);
    this.lastEvent = start;
    return start;
  }
}
