import { describe, expect, it } from "vitest";
import { Addresses, WRONG_CODES, sourceOf } from "./addresses.js";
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
    for (const other of ["2001:db8:12:34::9", "2001:0DB8:0012:0034:ffff:ffff:ffff:ffff", "2001:db8:12:34::"]) expect(sourceOf(other), other).toBe(home);
    for (const other of ["2001:db8:12:35::9", "2001:db8::34:1:2:3:4", "::1"]) expect(sourceOf(other), other).not.toBe(home);
    expect(sourceOf("2001:db8::1")).toBe(sourceOf("2001:db8:0:0:5::1"));
  });

  it("doesn't tell the address", () => {
    expect(sourceOf("203.0.113.7")).toMatch(/^[\w-]{43}$/);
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

  it("never keep out a player with their seat's token, and tell one without it nothing", () => {
    const { addresses } = usedUp();
    expect(addresses.comeBack("here", () => "my seat")).toBe("my seat");
    // Whether the room exists ("not-in-room") or not ("not-found"), the answer is the same.
    for (const why of ["not-in-room", "not-found"] as const) {
      expect(reason(() => addresses.comeBack("here", () => { throw new RoomError(why, why); }))).toBe("too-many-guesses");
    }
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
