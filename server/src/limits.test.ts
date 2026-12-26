import { describe, expect, it } from "vitest";
import { ABUSE_REFUSALS, ABUSE_WINDOW_MS, Buckets, LIMITS, RateLimiter, measure } from "./limits.js";

/** A limiter on a clock the test moves. */
function limiter() {
  let now = 0;
  return { limiter: new RateLimiter(() => now), wait: (ms: number) => (now += ms) };
}

describe("the rate limiter", () => {
  it("lets a burst through, then refuses until the bucket fills again", () => {
    const { limiter: l, wait } = limiter();
    const { burst } = LIMITS["chat:send"]!;
    for (let i = 0; i < burst; i++) expect(l.speed("chat:send")).toBe("ok");
    expect(l.speed("chat:send")).toBe("too-fast");
    wait(500); // 0.5 a second: not yet one
    expect(l.speed("chat:send")).toBe("too-fast");
    wait(1600);
    expect(l.speed("chat:send")).toBe("ok");
    expect(l.speed("chat:send")).toBe("too-fast");
  });

  it("never holds more than the burst, however long it was quiet", () => {
    const { limiter: l, wait } = limiter();
    wait(3_600_000);
    const { burst } = LIMITS["chat:send"]!;
    for (let i = 0; i < burst; i++) expect(l.speed("chat:send")).toBe("ok");
    expect(l.speed("chat:send")).toBe("too-fast");
  });

  it("counts each kind of message on its own", () => {
    const { limiter: l } = limiter();
    for (let i = 0; i < LIMITS["chat:voice"]!.burst; i++) l.speed("chat:voice");
    expect(l.speed("chat:voice")).toBe("too-fast");
    expect(l.speed("game:move")).toBe("ok");
    expect(l.speed("chat:send")).toBe("ok");
  });

  it("gives all unknown messages one small bucket, so inventing names gets nowhere", () => {
    const { limiter: l } = limiter();
    const verdicts = Array.from({ length: 50 }, (_, i) => l.speed(`made-up-${i}`));
    expect(verdicts.filter((v) => v === "ok").length).toBeLessThanOrEqual(5);
    expect(verdicts).toContain("too-fast");
    expect(l.speed("__proto__")).toBe("too-fast");
    expect(l.speed("constructor")).toBe("too-fast");
  });

  it("refuses a message that is too big for its kind, without using up the bucket", () => {
    const { limiter: l } = limiter();
    expect(l.size("chat:send", LIMITS["chat:send"]!.maxChars)).toBe("ok");
    expect(l.size("chat:send", LIMITS["chat:send"]!.maxChars + 1)).toBe("too-big");
    for (let i = 0; i < LIMITS["chat:send"]!.burst; i++) expect(l.speed("chat:send")).toBe("ok");
  });

  it("calls a connection abusive after many refusals in a short time, and forgives slowly", () => {
    const { limiter: l, wait } = limiter();
    let verdict = "";
    for (let i = 0; i < ABUSE_REFUSALS; i++) verdict = l.size("chat:send", 1_000_000);
    expect(verdict).toBe("abusive");

    const { limiter: calm, wait: later } = limiter();
    for (let i = 0; i < ABUSE_REFUSALS - 1; i++) calm.size("chat:send", 1_000_000);
    later(ABUSE_WINDOW_MS + 1);
    expect(calm.size("chat:send", 1_000_000)).toBe("too-big");
    void wait;
  });
});

describe("buckets", () => {
  it("give out an amount only if they hold all of it", () => {
    let now = 0;
    const buckets = new Buckets(() => now);
    const rate = { burst: 100, perSecond: 10 };
    expect(buckets.take("a", rate, 101)).toBe(false);
    expect(buckets.take("a", rate, 70)).toBe(true);
    expect(buckets.take("a", rate, 40)).toBe(false);
    expect(buckets.take("a", rate, 30)).toBe(true);
    now = 1_000;
    expect(buckets.take("a", rate, 10)).toBe(true);
    expect(buckets.take("a", rate)).toBe(false);
  });

  it("are forgotten once they are full again, so visitors who left take no memory; one in use is kept", () => {
    let now = 0;
    const buckets = new Buckets(() => now);
    const rate = { burst: 2, perSecond: 1 };
    for (let i = 0; i < 900; i++) buckets.take(`visitor ${i}`, rate);
    now = 5_000;
    buckets.take("busy", rate);
    buckets.take("busy", rate);
    for (let i = 900; i < 999; i++) buckets.take(`visitor ${i}`, rate);
    expect(buckets.size).toBe(100);
    expect(buckets.has("busy", rate)).toBe(false);
  });

  it("looking into one takes nothing out", () => {
    const buckets = new Buckets(() => 0);
    const rate = { burst: 1, perSecond: 1 };
    for (let i = 0; i < 5; i++) expect(buckets.has("a", rate)).toBe(true);
    expect([buckets.take("a", rate), buckets.has("a", rate), buckets.take("a", rate)]).toEqual([true, false, false]);
  });
});

describe("measuring a message", () => {
  it("counts text and the size of what holds it, and spots binary", () => {
    expect(measure([{ text: "hello" }]).chars).toBeGreaterThan(5);
    expect(measure(["x".repeat(1000)]).chars).toBeGreaterThanOrEqual(1000);
    expect(measure([{ audio: Buffer.from("ab") }])).toMatchObject({ binary: true });
    expect(measure([new Uint8Array(3)]).binary).toBe(true);
    expect(measure([{ a: 1 }, () => {}]).binary).toBe(false);
  });

  it("counts a very deep or very wide thing as too big instead of walking all of it", () => {
    let deep: unknown = "x";
    for (let i = 0; i < 100; i++) deep = [deep];
    expect(measure([deep]).chars).toBeGreaterThan(1_000_000);
    expect(measure([Array.from({ length: 2_000_000 }, () => 1)]).chars).toBeGreaterThan(1_000_000);
  });
});
