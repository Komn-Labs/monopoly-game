/**
 * Where a connection comes from, for the limits that reconnecting must not
 * reset (issue #243). A new connection costs nothing, so what one connection
 * may do (limits.ts) holds nobody back who opens another.
 *
 * An internet address is personal data (SPEC.md Part 2, C5): it is scrambled at
 * once with a key made anew at each start, kept in memory only, until the server
 * restarts at the latest, and never saved, logged or sent. Many players can share one
 * (a home, a school, a mobile network), so these limits are roomy.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { Buckets, type Rate } from "./limits.js";
import { RoomError } from "./rooms.js";

/**
 * The parts of an address to count by, the widest first. An IPv6 customer can
 * use as many addresses as they like: a home gets a /56 or less, but some get a
 * /48, which on a mobile network can hold thousands of phones. So both count,
 * and the wide one may do more (`WIDE`).
 */
function networks(address: string): string[] {
  if (!address.includes(":") || address.includes(".")) return [address.slice(address.lastIndexOf(":") + 1)]; // IPv4, also inside IPv6
  const [head = "", tail] = address.toLowerCase().split("::");
  const parts = head === "" ? [] : head.split(":");
  const after = tail ? tail.split(":") : [];
  while (tail !== undefined && parts.length + after.length < 8) parts.push("0");
  const [a, b, c, d] = [...parts, ...after].map((part) => parseInt(part, 16));
  return [`${a}:${b}:${c}`, `${a}:${b}:${c}:${(d ?? 0) >> 8}`];
}

// Made when first needed: Cloudflare gives no random values while a program loads.
let key: Buffer | undefined;

/** A name for where a connection comes from: the same for the same network until the server restarts. Without an address (tests) each connection is its own. */
export function sourceOf(address: string | null | undefined): string {
  key ??= randomBytes(32);
  return address ? networks(address).map((part) => createHmac("sha256", key!).update(part).digest("base64url")).join("/") : randomUUID();
}

/** A wide network may do this many times what one customer may. */
export const WIDE = 2;

/** The names a source's doings count for, and how many times the usual limit each may use. */
export function countedFor(source: string): Array<{ name: string; times: number }> {
  const slash = source.indexOf("/");
  return slash < 0 ? [{ name: source, times: 1 }] : [{ name: source, times: 1 }, { name: source.slice(0, slash), times: WIDE }];
}

/** Wrong room codes from one address: this many at once, then ten a minute. One connection has less (`GuessLimit`). */
export const WRONG_CODES: Rate = { burst: 30, perSecond: 10 / 60 };
/** The most rooms open at once that one address opened: a fifth of `MAX_ROOMS`, so nobody alone can take them all. */
export const MAX_ROOMS_AN_ADDRESS = 20;

/** Reports that arrived from one address: this many at once, then one a minute, and as many from people who only watch. One connection has less (`LIMITS`). */
export const REPORTS: Rate = { burst: 5, perSecond: 1 / 60 };

/**
 * How much text one address may send in long messages (`LONG` in limits.ts), in
 * characters. Reading one stops every game for as long as it takes, up to half a
 * second for a made-up copy of 2 million. A copy of a long game (1,000 moves) is
 * about 160,000: after a restart a whole school can come back at once.
 */
export const LONG_TEXT: Rate = { burst: 6_000_000, perSecond: 200_000 };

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
   * themselves away. A player coming back who proves their seat isn't asked
   * (`provesSeat` in rooms.ts): a stranger on the same mobile network who tries
   * codes must not cost anyone their seat.
   */
  guess<T>(source: string, lookup: () => T): T {
    if (!this.has("code", source, WRONG_CODES)) {
      throw new RoomError("too-many-guesses", "Too many wrong room codes; please wait a minute and try again");
    }
    try {
      return lookup();
    } catch (error) {
      if (error instanceof RoomError && error.reason === "not-found") this.take("code", source, WRONG_CODES);
      throw error;
    }
  }

  /** Counts a long message; false: there were too many, and it must not be read. */
  mayRead(source: string, chars: number): boolean {
    if (!this.has("long", source, LONG_TEXT, chars)) return false;
    this.take("long", source, LONG_TEXT, chars);
    return true;
  }

  /**
   * Sends a report, unless too many came from here. Watching takes nothing from
   * the players: a stranger on the same network must not keep a player's report
   * out. One that didn't arrive isn't counted.
   */
  async report(source: string, watching: boolean, send: () => Promise<boolean>): Promise<boolean> {
    const what = `${watching ? "watcher's" : "player's"} report`;
    if (!this.has(what, source, REPORTS)) throw new RoomError("too-fast", "Too many reports were sent from your network; please wait a minute and try again");
    this.take(what, source, REPORTS);
    const arrived = await send();
    if (!arrived) for (const { name, times } of countedFor(source)) this.buckets.giveBack(`${what} ${name}`, timesOf(REPORTS, times));
    return arrived;
  }

  /** Refuses another room to an address that has too many open. */
  mayOpen(source: string): void {
    const opened = [...this.openers.values()].flatMap((opener) => countedFor(opener).map(({ name }) => name));
    if (countedFor(source).every(({ name, times }) => opened.filter((one) => one === name).length < this.maxRooms * times)) return;
    throw new RoomError("server-busy", "Too many rooms are open from your network right now; please close one, or try again in a while");
  }

  opened(source: string, code: string): void {
    this.openers.set(code, source);
  }

  /** Someone is back in a room. After a restart nobody knows who opened it: it counts for whoever is back first. */
  back(source: string, code: string): void {
    if (!this.openers.has(code)) this.openers.set(code, source);
  }

  private has(what: string, source: string, rate: Rate, many = 1): boolean {
    return countedFor(source).every(({ name, times }) => this.buckets.has(`${what} ${name}`, timesOf(rate, times), many));
  }

  private take(what: string, source: string, rate: Rate, many = 1): void {
    for (const { name, times } of countedFor(source)) this.buckets.take(`${what} ${name}`, timesOf(rate, times), many);
  }

  closed(code: string): void {
    this.openers.delete(code);
  }
}

const timesOf = ({ burst, perSecond }: Rate, times: number): Rate => ({ burst: burst * times, perSecond: perSecond * times });
