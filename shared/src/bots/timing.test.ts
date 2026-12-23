/** Bot delays and names. */
import { describe, expect, it } from "vitest";
import { nextRandom, seedRng } from "../rng.js";
import { BOT_NAMES, pickBotName } from "./names.js";
import { BOT_STYLES, type BotPersonality } from "./personality.js";
import { MAX_DELAY_MS, botDelay, type DelayKind } from "./timing.js";

const rand = (seed: string) => {
  const holder = { rng: seedRng(seed) };
  return () => nextRandom(holder);
};
const bot = (style: BotPersonality["style"]): BotPersonality => ({ style, skill: 0.8 });
const KINDS: DelayKind[] = ["simple", "choice", "bid", "answerOffer", "makeOffer", "first"];
/** The range each kind stays in with no long pause, for a normal-speed bot. */
const RANGE: Record<DelayKind, [number, number]> = {
  simple: [1000, 4000],
  choice: [3000, 8000],
  bid: [1500, 6000],
  answerOffer: [5000, 15000],
  makeOffer: [6000, 15000],
  first: [2000, 5000],
};
const draw = (kind: DelayKind, style: BotPersonality["style"], n = 10_000) => {
  const random = rand(`${kind}/${style}`);
  return Array.from({ length: n }, () => botDelay(kind, bot(style), random));
};

describe("botDelay", () => {
  it.each(KINDS)("%s: 10,000 delays stay in range, never over 20 s, and vary", (kind) => {
    const [min, max] = RANGE[kind];
    for (const style of BOT_STYLES) {
      const delays = draw(kind, style);
      const speed = { careful: 1.3, steady: 1, bold: 0.7, trader: 1 }[style];
      expect(Math.min(...delays)).toBeGreaterThanOrEqual(Math.round(min * speed) - 1);
      expect(Math.max(...delays)).toBeLessThanOrEqual(MAX_DELAY_MS);
      // Most delays are within the plain range (the rest are the rare long pauses).
      const plain = delays.filter((d) => d <= max * speed + 1).length;
      expect(plain / delays.length).toBeGreaterThan(0.93);
      // Varied: many different values, spread over the range.
      expect(new Set(delays).size).toBeGreaterThan(1000);
      const sorted = [...delays].sort((a, b) => a - b);
      expect(sorted[Math.floor(sorted.length * 0.9)]! - sorted[Math.floor(sorted.length * 0.1)]!).toBeGreaterThan((max - min) * speed * 0.3);
    }
  });

  it("simple moves most often take about 2 s", () => {
    const delays = draw("simple", "steady");
    const near = delays.filter((d) => d >= 1500 && d <= 2500).length;
    expect(near / delays.length).toBeGreaterThan(0.3);
    expect(delays.filter((d) => d > 3200 && d <= 4000).length).toBeLessThan(near / 2);
  });

  it("pauses 6–12 s longer about 1 time in 25, and never in an auction", () => {
    const long = (kind: DelayKind) => draw(kind, "steady").filter((d) => d > RANGE[kind][1]).length;
    expect(long("simple") / 10_000).toBeGreaterThan(0.025);
    expect(long("simple") / 10_000).toBeLessThan(0.055);
    expect(long("bid")).toBe(0);
  });

  it("quick bots run about 0.7 times and slow ones about 1.3 times the usual", () => {
    const mean = (style: BotPersonality["style"]) => draw("choice", style).reduce((a, b) => a + b, 0) / 10_000;
    expect(mean("bold") / mean("steady")).toBeCloseTo(0.7, 1);
    expect(mean("careful") / mean("steady")).toBeCloseTo(1.3, 1);
  });

  it("is the same for the same random numbers", () => {
    expect(draw("choice", "bold", 50)).toEqual(draw("choice", "bold", 50));
  });
});

describe("bot names", () => {
  it("has about 150 names, none twice (any case), written plainly", () => {
    expect(BOT_NAMES.length).toBeGreaterThanOrEqual(150);
    expect(new Set(BOT_NAMES.map((n) => n.toLowerCase())).size).toBe(BOT_NAMES.length);
    for (const name of BOT_NAMES) expect(name).toMatch(/^[A-Z][a-z]+$/);
  });

  it("picks a name nobody in the room has, ignoring case, and uses them all in time", () => {
    const random = rand("names");
    const taken = ["ALICE", "  liam "];
    for (let i = 0; i < 500; i++) {
      const name = pickBotName(taken, random);
      expect(["alice", "liam"]).not.toContain(name.toLowerCase());
    }
    const room: string[] = [];
    for (let i = 0; i < BOT_NAMES.length; i++) room.push(pickBotName(room.map((n) => n.toUpperCase()), random));
    expect(new Set(room.map((n) => n.toLowerCase())).size).toBe(BOT_NAMES.length);
    // Every name is taken: still a name nobody has.
    expect(room).not.toContain(pickBotName(room, random));
  });
});
