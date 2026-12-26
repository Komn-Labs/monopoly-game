/**
 * Where a connection comes from, for the limits that reconnecting must not
 * reset (issue #243). A new connection costs nothing, so what one connection
 * may do (limits.ts) holds nobody back who opens another.
 *
 * An internet address is personal data (SPEC.md Part 2, C5): it is scrambled at
 * once with a key made anew at each start, kept in memory only for as long as a
 * limit needs it, and never saved, logged or sent. Many players can share one
 * (a home, a school, a mobile network), so these limits are roomy.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { Buckets, type Rate } from "./limits.js";
import { RoomError } from "./rooms.js";

/** The first half of an IPv6 address, the part a provider gives a customer: the rest they can choose at will. */
function network(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address.slice(address.lastIndexOf(":") + 1); // IPv4, also inside IPv6
  const [head = "", tail] = address.toLowerCase().split("::");
  const parts = head === "" ? [] : head.split(":");
  const after = tail ? tail.split(":") : [];
  while (tail !== undefined && parts.length + after.length < 8) parts.push("0");
  return [...parts, ...after].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}

// Made when first needed: Cloudflare gives no random values while a program loads.
let key: Buffer | undefined;

/** A name for where a connection comes from: the same for the same address until the server restarts. Without an address (tests) each connection is its own. */
export function sourceOf(address: string | null | undefined): string {
  key ??= randomBytes(32);
  return address ? createHmac("sha256", key).update(network(address)).digest("base64url") : randomUUID();
}

/** Wrong room codes from one address: this many at once, then ten a minute. One connection has less (`GuessLimit`). */
export const WRONG_CODES: Rate = { burst: 30, perSecond: 10 / 60 };
/** The most rooms open at once that one address opened: a fifth of `MAX_ROOMS`, so nobody alone can take them all. */
export const MAX_ROOMS_AN_ADDRESS = 20;

/** Reports of players from one address: this many at once, then one a minute. One connection has less (`LIMITS`). */
export const REPORTS: Rate = { burst: 5, perSecond: 1 / 60 };

/**
 * How much text one address may send in big messages (`BIG` in limits.ts), in
 * characters. Reading one stops every game for as long as it takes, up to half a
 * second for a made-up copy of 2 million. A copy of a long game (1,000 moves) is
 * about 160,000: after a restart a whole school can come back at once.
 */
export const BIG_TEXT: Rate = { burst: 6_000_000, perSecond: 200_000 };

/** What each address has done lately. */
export class Addresses {
  private readonly buckets: Buckets;
  /** Which address opened each open room. */
  private readonly openers = new Map<string, string>();

  constructor(
    now: () => number = Date.now,
    private readonly maxRooms = MAX_ROOMS_AN_ADDRESS,
  ) {
    this.buckets = new Buckets(now);
  }

  /**
   * Runs a lookup by room code; a "not-found" counts as a wrong one. After too
   * many, every code is refused without a look, as right ones would give
   * themselves away.
   */
  guess<T>(source: string, lookup: () => T): T {
    if (!this.buckets.has(`code ${source}`, WRONG_CODES)) throw tooManyCodes();
    return this.counted(source, lookup);
  }

  /**
   * The same for a player coming back with their seat's token. Nobody can guess
   * one, so the right one is always let in: a stranger on the same mobile network
   * who tries codes must not cost anyone their seat. Every other answer is the same.
   */
  comeBack<T>(source: string, rejoin: () => T): T {
    if (this.buckets.has(`code ${source}`, WRONG_CODES)) return this.counted(source, rejoin);
    try {
      return rejoin();
    } catch (error) {
      throw error instanceof RoomError ? tooManyCodes() : error;
    }
  }

  private counted<T>(source: string, lookup: () => T): T {
    try {
      return lookup();
    } catch (error) {
      if (error instanceof RoomError && error.reason === "not-found") this.buckets.take(`code ${source}`, WRONG_CODES);
      throw error;
    }
  }

  /** Counts a big message; false: there were too many, and it must not be read. */
  mayRead(source: string, chars: number): boolean {
    return this.buckets.take(`big ${source}`, BIG_TEXT, chars);
  }

  /** Counts a report, and refuses it when there were too many. */
  report(source: string): void {
    if (this.buckets.take(`report ${source}`, REPORTS)) return;
    throw new RoomError("too-fast", "Too many reports were sent from your network; please wait a minute and try again");
  }

  /** Refuses another room to an address that has too many open. */
  mayOpen(source: string): void {
    if ([...this.openers.values()].filter((opener) => opener === source).length < this.maxRooms) return;
    throw new RoomError("server-busy", "Too many rooms are open from your network right now; please close one, or try again in a while");
  }

  opened(source: string, code: string): void {
    this.openers.set(code, source);
  }

  closed(code: string): void {
    this.openers.delete(code);
  }
}

const tooManyCodes = () => new RoomError("too-many-guesses", "Too many wrong room codes; please wait a minute and try again");
