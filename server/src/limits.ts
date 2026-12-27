/**
 * How fast one connection may send (SPEC.md Part 2: the server checks the
 * shape, size and rate of every incoming message, and never the rules). Each
 * kind of message has a bucket that holds a few at once and fills up at a
 * steady rate; a message that finds its bucket empty is refused with
 * `too-fast` and does nothing. That is decided by its name alone, so refusing
 * it costs nothing (issue #243). A connection that keeps sending after being
 * refused many times is disconnected.
 */

import { MAX_VOICE_BYTES } from "@game/shared";

export interface Rate {
  /** How many may come at once. */
  burst: number;
  /** How many more are allowed each second, once the burst is used. */
  perSecond: number;
}

export interface Limit extends Rate {
  /** The most JSON text (characters) the message's arguments may take; larger is refused. */
  maxChars: number;
}

/** Plenty for a person playing, little for a program flooding. Messages not listed here use `OTHER`. */
export const LIMITS: Readonly<Record<string, Limit>> = {
  "ping": { burst: 5, perSecond: 1, maxChars: 100 },
  "game:move": { burst: 30, perSecond: 10, maxChars: 6_000 },
  "offer:looking": { burst: 10, perSecond: 5, maxChars: 200 },
  "chat:send": { burst: 5, perSecond: 0.5, maxChars: 6_000 },
  // A recording is binary: its size is checked on its own (voice.ts) and by `maxFrame`.
  "chat:voice": { burst: 2, perSecond: 0.1, maxChars: 1_000 },
  // Each one reaches a person: a few at once, then one a minute.
  "chat:report": { burst: 3, perSecond: 1 / 60, maxChars: 300 },
  "call:join": { burst: 5, perSecond: 0.2, maxChars: 100 },
  "call:leave": { burst: 5, perSecond: 0.5, maxChars: 100 },
  "call:mute": { burst: 10, perSecond: 1, maxChars: 100 },
  // One who joins sends each of the others an offer and a few lists of candidates.
  "call:signal": { burst: 60, perSecond: 10, maxChars: 20_000 },
  "push:key": { burst: 5, perSecond: 0.5, maxChars: 100 },
  "push:on": { burst: 5, perSecond: 0.2, maxChars: 1_500 },
  "push:off": { burst: 5, perSecond: 0.2, maxChars: 100 },
  "page:looking": { burst: 10, perSecond: 1, maxChars: 100 },
  "clock:extend": { burst: 3, perSecond: 0.2, maxChars: 100 },
  "room:create": { burst: 3, perSecond: 0.05, maxChars: 1_000 },
  "room:join": { burst: 5, perSecond: 0.5, maxChars: 1_000 },
  "room:watch": { burst: 5, perSecond: 0.5, maxChars: 1_000 },
  "room:rejoin": { burst: 5, perSecond: 0.5, maxChars: 1_000 },
  // A browser's whole copy of a long game: about 160 characters a move, so over 10,000 moves.
  "room:restore": { burst: 3, perSecond: 0.1, maxChars: 2_000_000 },
  "room:leave": { burst: 5, perSecond: 0.5, maxChars: 100 },
  "rooms:list": { burst: 5, perSecond: 0.5, maxChars: 100 },
  "seat:color": { burst: 5, perSecond: 1, maxChars: 200 },
  "room:settings": { burst: 5, perSecond: 1, maxChars: 1_000 },
  "game:start": { burst: 3, perSecond: 0.2, maxChars: 100 },
  "player:counted": { burst: 5, perSecond: 0.1, maxChars: 100 },
  "player:forget": { burst: 5, perSecond: 0.1, maxChars: 100 },
};

export const OTHER: Limit = { burst: 5, perSecond: 0.5, maxChars: 1_000 };

/**
 * The longest text worth reading as this message. Reading a text can take twenty
 * times its size in memory, which all rooms share (SPEC.md Part 2, D), so it is
 * checked before that. The limits above count what was read, and say so kindly
 * to a sender only a little over them.
 */
export function maxFrame(event: string | null): number {
  if (event === "room:restore") return LIMITS["room:restore"]!.maxChars;
  // base64 takes 4 characters for 3 bytes.
  if (event === "chat:voice") return Math.ceil(MAX_VOICE_BYTES / 3) * 4 + 1_000;
  return 40_000;
}

/**
 * A longer text takes from what its address may send (`LONG_TEXT` in
 * addresses.ts). Few are in a game: copies of it, recordings, and what
 * browsers say to begin a live chat. Without this, many of a middling size do
 * what one big one can't.
 */
export const LONG = 2_000;

/** Messages refused this many times within `ABUSE_WINDOW_MS` cost a connection its place. */
export const ABUSE_REFUSALS = 100;
export const ABUSE_WINDOW_MS = 10_000;

export type Verdict = "ok" | "too-fast" | "too-big" | "abusive";

/** Buckets that fill up again are forgotten once there are this many. */
const SWEEP_AT = 1_000;

/** Named buckets: each holds `burst` at once and fills up at a steady rate. */
export class Buckets {
  private readonly buckets = new Map<string, { tokens: number; at: number; rate: Rate }>();
  private sweepAt = SWEEP_AT;

  constructor(private readonly now: () => number = Date.now) {}

  /** What is in the bucket now; one never used is full. */
  private level(name: string, { burst, perSecond }: Rate): number {
    const bucket = this.buckets.get(name);
    return bucket ? Math.min(burst, bucket.tokens + ((this.now() - bucket.at) / 1000) * perSecond) : burst;
  }

  has(name: string, rate: Rate, amount = 1): boolean {
    return this.level(name, rate) >= amount;
  }

  /** Takes one out, or `amount`; false, and takes nothing, when there isn't that much. */
  take(name: string, rate: Rate, amount = 1): boolean {
    const tokens = this.level(name, rate);
    const taken = tokens >= amount;
    this.buckets.set(name, { tokens: taken ? tokens - amount : tokens, at: this.now(), rate });
    if (this.buckets.size >= this.sweepAt) this.sweep();
    return taken;
  }

  /** Puts one back that was taken for nothing. */
  giveBack(name: string, rate: Rate): void {
    this.buckets.set(name, { tokens: Math.min(rate.burst, this.level(name, rate) + 1), at: this.now(), rate });
  }

  /** Forgets the full ones, which are as good as never used; next when there are twice as many as are left. */
  private sweep(): void {
    for (const [name, { rate }] of this.buckets) if (this.level(name, rate) >= rate.burst) this.buckets.delete(name);
    this.sweepAt = Math.max(SWEEP_AT, this.buckets.size * 2);
  }

  get size(): number {
    return this.buckets.size;
  }
}

const limitOf = (event: string): Limit => (Object.hasOwn(LIMITS, event) ? LIMITS[event]! : OTHER);

/** One connection's buckets. */
export class RateLimiter {
  private readonly buckets: Buckets;
  private refusals: number[] = [];

  constructor(private readonly now: () => number = Date.now) {
    this.buckets = new Buckets(now);
  }

  /** Whether the connection may send `event` now. */
  speed(event: string): Verdict {
    // An unknown event name gets one shared bucket, not a new one each time.
    const name = Object.hasOwn(LIMITS, event) ? event : "other";
    return this.buckets.take(name, limitOf(event)) ? "ok" : this.refuse("too-fast");
  }

  /** Whether arguments of `chars` characters of JSON are few enough for `event`. */
  size(event: string, chars: number): Verdict {
    return chars > limitOf(event).maxChars ? this.refuse("too-big") : "ok";
  }

  /** Counts a refusal: many in a short time make the connection abusive. */
  refuse(verdict: "too-fast" | "too-big"): Verdict {
    const now = this.now();
    this.refusals = this.refusals.filter((at) => now - at < ABUSE_WINDOW_MS);
    this.refusals.push(now);
    return this.refusals.length >= ABUSE_REFUSALS ? "abusive" : verdict;
  }
}

/** What the arguments of a message hold, counted without trusting them: characters of text and numbers, and whether any is binary. */
export function measure(args: readonly unknown[]): { chars: number; binary: boolean } {
  let chars = 0;
  let binary = false;
  const walk = (value: unknown, depth: number): void => {
    // Past a size no message may reach, stop counting: it is refused anyway.
    if (chars > 10_000_000) return;
    if (typeof value === "string") chars += value.length + 2;
    else if (typeof value === "number" || typeof value === "boolean" || value === null || value === undefined) chars += 8;
    else if (typeof value === "function") chars += 0;
    else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) binary = true;
    else if (depth > 20) chars += 10_000_000;
    else if (Array.isArray(value)) {
      chars += 2 + value.length;
      for (const item of value) walk(item, depth + 1);
    } else if (typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        chars += key.length + 4;
        walk(item, depth + 1);
      }
    }
  };
  for (const arg of args) walk(arg, 0);
  return { chars, binary };
}
