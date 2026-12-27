import { describe, expect, it } from "vitest";
import { Addresses, REPORTS, WIDE, WRONG_CODES, countedFor, sourceOf } from "./addresses.js";
import { LIMITS } from "./limits.js";
import { RoomError } from "./rooms.js";

describe("where a connection comes from", () => {
  it("is the same for one address, and another for another", () => {
    expect(sourceOf("203.0.113.7")).toBe(sourceOf("203.0.113.7"));
    expect(sourceOf("203.0.113.7")).toBe(sourceOf("::ffff:203.0.113.7"));
    expect(sourceOf("203.0.113.7")).not.toBe(sourceOf("203.0.113.8"));
  });

  it("is the same for all of a customer's IPv6 addresses, however they are written", () => {
    const home = sourceOf("2001:db8:12:34:1:2:3:4");
    for (const other of ["2001:db8:12:34::9", "2001:0DB8:0012:0034:ffff:ffff:ffff:ffff", "2001:db8:12:34::", "2001:db8:12:ff::1", "2001:db8:12::1"]) expect(sourceOf(other), other).toBe(home);
    for (const other of ["2001:db8:12:134::9", "2001:db8:12:1200::", "2001:db8::34:1:2:3:4", "::1"]) expect(sourceOf(other), other).not.toBe(home);
    expect(sourceOf("2001:db8::1")).toBe(sourceOf("2001:db8:0:0:5::1"));
  });

  it("counts an IPv6 network for its wide one too, which may do more; an IPv4 address only for itself", () => {
    const wide = (address: string) => countedFor(sourceOf(address)).find(({ times }) => times === WIDE)?.name;
    expect(wide("2001:db8:12:34::1")).toBe(wide("2001:db8:12:ff34::1"));
    expect(wide("2001:db8:12:34::1")).not.toBe(wide("2001:db8:13:34::1"));
    expect(countedFor(sourceOf("203.0.113.7"))).toEqual([{ name: sourceOf("203.0.113.7"), times: 1 }]);
  });

  it("doesn't tell the address", () => {
    expect(sourceOf("203.0.113.7")).toMatch(/^[\w-]{43}$/);
    expect(sourceOf("2001:db8:12:34::1")).toMatch(/^[\w-]{43}\/[\w-]{43}$/);
  });

  it("without an address, is each connection's own", () => {
    for (const nothing of [null, undefined, ""]) expect(sourceOf(nothing)).not.toBe(sourceOf(nothing));
  });
});

describe("wrong room codes from one address", () => {
  const notFound = () => {
    throw new RoomError("not-found", "no such room");
  };
  const reason = (run: () => unknown): string | null => {
    try {
      run();
      return null;
    } catch (error) {
      return (error as RoomError).reason;
    }
  };
  /** An address that has used up its wrong codes. */
  function usedUp() {
    let now = 0;
    const addresses = new Addresses(() => now);
    for (let i = 0; i < WRONG_CODES.burst; i++) expect(reason(() => addresses.guess("here", notFound))).toBe("not-found");
    return { addresses, wait: (ms: number) => (now += ms) };
  }

  it("are limited: then every code is refused without a look, for this address only", () => {
    const { addresses } = usedUp();
    let looked = false;
    expect(reason(() => addresses.guess("here", () => (looked = true)))).toBe("too-many-guesses");
    expect(looked).toBe(false);
    expect(addresses.guess("elsewhere", () => "room")).toBe("room");
  });

  it("are allowed again, ten a minute", () => {
    const { addresses, wait } = usedUp();
    wait(60_000);
    for (let i = 0; i < 10; i++) expect(reason(() => addresses.guess("here", notFound))).toBe("not-found");
    expect(reason(() => addresses.guess("here", notFound))).toBe("too-many-guesses");
  });

  it("right codes and other refusals cost nothing", () => {
    const addresses = new Addresses(() => 0);
    for (let i = 0; i < 100; i++) {
      expect(addresses.guess("here", () => "room")).toBe("room");
      expect(reason(() => addresses.guess("here", () => { throw new RoomError("full", "full"); }))).toBe("full");
    }
  });
});

describe("reports from one address", () => {
  const no = async () => false;
  const yes = async () => true;
  const refused = (sent: Promise<boolean>) => sent.then(() => null, (error: RoomError) => error.reason);

  it("one that didn't arrive isn't counted, for a wide IPv6 network either, and watching takes nothing from the players", async () => {
    const addresses = new Addresses(() => 0);
    const at = (network: number) => sourceOf(`2001:db8:12:${(network * 256).toString(16)}::1`);
    for (let i = 0; i < REPORTS.burst * WIDE + 5; i++) expect(await addresses.report(at(i), false, no)).toBe(false);
    for (let i = 0; i < REPORTS.burst * WIDE; i++) expect(await addresses.report(at(i % WIDE), false, yes)).toBe(true);
    // Another home of the same wide network: that has sent its share.
    expect(await refused(addresses.report(at(9), false, yes))).toBe("too-fast");
    expect(await addresses.report(at(9), true, yes)).toBe(true);
    expect(await addresses.report(sourceOf("2001:db8:13::1"), false, yes)).toBe(true);
  });
});

describe("an IPv6 customer with many networks", () => {
  /** Addresses in 100 networks of one /48. */
  const sources = Array.from({ length: 100 }, (_, i) => sourceOf(`2001:db8:12:${(i * 256).toString(16)}::1`));

  it("gets no more wrong codes and rooms than a wide network may have", () => {
    const addresses = new Addresses(() => 0, 5);
    let looked = 0;
    let rooms = 0;
    for (const source of sources) {
      for (let i = 0; i < 40; i++) {
        try {
          addresses.guess(source, () => {
            looked++;
            throw new RoomError("not-found", "no such room");
          });
        } catch {
          // refused, or not found
        }
        try {
          addresses.mayOpen(source);
          addresses.opened(source, `room ${rooms++}`);
        } catch {
          // too many
        }
      }
    }
    expect(looked).toBe(WRONG_CODES.burst * WIDE);
    expect(rooms).toBe(5 * WIDE);
    expect(() => addresses.mayOpen(sourceOf("2001:db8:13::1"))).not.toThrow();
  });
});

describe("big messages from one address", () => {
  it("a whole class can send its copies of the game at once; copies of the largest size are few", () => {
    let now = 0;
    const addresses = new Addresses(() => now);
    for (let i = 0; i < 30; i++) expect(addresses.mayRead("school", 160_000)).toBe(true);
    const largest = LIMITS["room:restore"]!.maxChars;
    const read = () => Array.from({ length: 50 }, () => addresses.mayRead("here", largest)).filter(Boolean).length;
    expect(read()).toBe(3);
    now = 10_000; // when a page tries again (COPY_AGAIN_MS in the client's onlineSession.ts)
    expect(read()).toBe(1);
    expect(addresses.mayRead("elsewhere", largest)).toBe(true);
  });
});

describe("rooms opened from one address", () => {
  it("found again after a restart count for whoever is back first", () => {
    const addresses = new Addresses(Date.now, 1);
    addresses.back("here", "AAAA");
    addresses.back("elsewhere", "AAAA");
    expect(() => addresses.mayOpen("here")).toThrow(/Too many rooms/);
    expect(() => addresses.mayOpen("elsewhere")).not.toThrow();
  });

  it("are limited, and a room that closes makes space", () => {
    const addresses = new Addresses(Date.now, 2);
    for (const code of ["AAAA", "BBBB"]) {
      addresses.mayOpen("here");
      addresses.opened("here", code);
    }
    expect(() => addresses.mayOpen("here")).toThrow(/Too many rooms/);
    expect(() => addresses.mayOpen("elsewhere")).not.toThrow();
    addresses.closed("AAAA");
    expect(() => addresses.mayOpen("here")).not.toThrow();
  });
});
