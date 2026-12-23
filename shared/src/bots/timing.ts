/**
 * How long a bot waits before a move (docs/BOTS.md, section 6), so it plays at
 * a person's pace. The runner (the screen now, the host's browser online)
 * waits this long from when it finished showing the last move.
 *
 * Never over `MAX_DELAY_MS`: a person gets a kick vote after 30 s without
 * moving, and a bot must never come close.
 */
import type { BotPersonality } from "./personality.js";
import { STYLES } from "./personality.js";

export type DelayKind =
  /** Roll, end the turn, pay the fine. */
  | "simple"
  /** Buy or not, tax, jail, build, sell. */
  | "choice"
  /** A bid in an auction, after the last bid. */
  | "bid"
  /** Answering a trade offer. */
  | "answerOffer"
  /** Making a trade offer. */
  | "makeOffer"
  /** The first move of the game. */
  | "first";

export const MAX_DELAY_MS = 20_000;

/** The usual range of each kind, in milliseconds, and where it most often falls (`mode`). */
const RANGES: Record<DelayKind, { min: number; max: number; mode?: number }> = {
  simple: { min: 1000, max: 4000, mode: 2000 },
  choice: { min: 3000, max: 8000 },
  bid: { min: 1500, max: 6000 },
  answerOffer: { min: 5000, max: 15000 },
  makeOffer: { min: 6000, max: 15000 },
  first: { min: 2000, max: 5000 },
};

/** About one move in this many pauses a while longer, as a person sometimes does (not in auctions). */
const LONG_PAUSE_ONE_IN = 25;
const LONG_PAUSE = { min: 6000, max: 12000 };

/** A number from `min` to `max`, most often near `mode` (or the middle). */
function spread(random: () => number, min: number, max: number, mode = (min + max) / 2): number {
  // A triangular spread: the mix of two draws is bunched toward the middle.
  const u = random();
  const cut = (mode - min) / (max - min);
  return u < cut ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

/** How long, in milliseconds, this bot waits before a move of this kind. */
export function botDelay(kind: DelayKind, personality: BotPersonality, random: () => number): number {
  const range = RANGES[kind];
  let ms = spread(random, range.min, range.max, range.mode);
  if (kind !== "bid" && random() * LONG_PAUSE_ONE_IN < 1) ms += LONG_PAUSE.min + random() * (LONG_PAUSE.max - LONG_PAUSE.min);
  ms *= STYLES[personality.style].speed;
  return Math.round(Math.min(MAX_DELAY_MS, ms));
}
