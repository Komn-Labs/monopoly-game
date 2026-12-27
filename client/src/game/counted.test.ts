import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_DAYS } from "../../../server/src/stats/players.js";
import { COUNTED_DAYS, COUNTED_KEY, Counted, CountedQuestion, CountedTeller, FORGET_KEY, LONGEST_FORGET_MS } from "./counted.js";

const store = () => {
  const items = new Map<string, string>();
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, to: string) => void items.set(key, to), removeItem: (key: string) => void items.delete(key) };
};
let made = 0;
const newNumber = () => String(++made).padStart(32, "0");
const make = (kept: ReturnType<typeof store> | null = store()) => ({ kept, counted: new Counted(kept, newNumber) });

beforeEach(() => {
  made = 0;
  vi.useFakeTimers({ now: Date.parse("2026-12-28T12:00:00Z") });
});
afterEach(() => void vi.useRealTimers());

describe("what this browser keeps", () => {
  it("is nothing before an answer, and after a no only the no", () => {
    const { kept, counted } = make();
    expect([counted.answer, counted.number, counted.toForget]).toEqual([null, null, []]);
    expect(kept!.items.size).toBe(0);
    counted.say(false);
    expect([counted.answer, counted.number]).toEqual(["no", null]);
    expect([...kept!.items]).toEqual([[COUNTED_KEY, "no"]]);
    expect(made).toBe(0);
  });

  it("is one number after a yes, the same on later visits", () => {
    const { kept, counted } = make();
    counted.say(true);
    counted.say(true);
    expect([counted.answer, counted.number]).toEqual(["yes", newestNumber(1)]);
    expect(new Counted(kept).number).toBe(newestNumber(1));
  });

  it("is a number the server takes, another in each browser", () => {
    const numbers = [0, 1].map(() => {
      const counted = new Counted(store());
      counted.say(true);
      return counted.number;
    });
    expect(numbers[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(numbers[0]).not.toBe(numbers[1]);
  });

  it("is no number any more after changing one's mind; the server is still to forget it", () => {
    const { kept, counted } = make();
    counted.say(true);
    counted.say(false);
    expect([counted.answer, counted.number, counted.toForget]).toEqual(["no", null, [newestNumber(1)]]);
    counted.say(true);
    counted.say(false);
    expect(counted.toForget).toEqual([newestNumber(1), newestNumber(2)]);
    for (const n of [1, 2]) counted.forgotten(newestNumber(n));
    expect(kept!.items.has(FORGET_KEY)).toBe(false);
  });

  it("ends after 13 months, as on the server, and then the player is asked again", () => {
    expect(COUNTED_DAYS).toBe(KEPT_DAYS);
    const { counted } = make();
    counted.say(true);
    vi.setSystemTime(Date.now() + COUNTED_DAYS * 86_400_000 - 1);
    expect(counted.answer).toBe("yes");
    vi.setSystemTime(Date.now() + 1);
    expect([counted.answer, counted.number, counted.toForget]).toEqual([null, null, [newestNumber(1)]]);
  });

  it("is nothing where nothing can be kept, or was spoiled", () => {
    const { counted } = make(null);
    counted.say(true);
    expect([counted.answer, counted.number, counted.canKeep]).toEqual([null, null, false]);
    const full = new Counted({ ...store(), setItem: () => { throw new Error("full"); } }, newNumber);
    full.say(true);
    expect(full.number).toBeNull();
    const { kept, counted: spoiled } = make();
    kept!.items.set(COUNTED_KEY, "something else");
    expect(spoiled.answer).toBeNull();
  });
});
const newestNumber = (n: number) => String(n).padStart(32, "0");

describe("the question", () => {
  const question = (kept = store() as ReturnType<typeof store> | null) => {
    const shown: boolean[] = [];
    const { counted } = make(kept);
    return { counted, shown, asked: new CountedQuestion(counted, (open) => void shown.push(open)) };
  };

  it("is asked once, and either answer lets the game go on", async () => {
    for (const yes of [true, false]) {
      const kept = store();
      const { asked, shown, counted } = question(kept);
      const going = asked.ask();
      asked.answer(yes);
      await going;
      await asked.ask();
      await question(kept).asked.ask();
      expect(shown).toEqual([true, false]);
      expect(counted.answer).toBe(yes ? "yes" : "no");
    }
  });

  it("closed without an answer keeps nothing, isn't asked again on this visit, and is on the next", async () => {
    const kept = store();
    const { asked, shown, counted } = question(kept);
    const going = asked.ask();
    asked.answer(null);
    await going;
    await asked.ask();
    expect(shown).toEqual([true, false]);
    expect(kept.items.size).toBe(0);
    // Nor when the page that asked was left for a room, and is there again.
    const again: boolean[] = [];
    await new CountedQuestion(counted, (open) => void again.push(open)).ask();
    expect(again).toEqual([]);
    const next = question(kept);
    void next.asked.ask();
    expect(next.shown).toEqual([true]);
  });

  it("two who ask at once wait for the same answer", async () => {
    const { asked } = question();
    const both = Promise.all([asked.ask(), asked.ask()]);
    asked.answer(false);
    await both;
  });

  it("isn't asked where the answer can't be kept", async () => {
    const { asked, shown } = question(null);
    await asked.ask();
    expect(shown).toEqual([]);
  });
});

describe("what the server is told", () => {
  const setUp = (connected = true) => {
    const { counted } = make();
    const answers: Array<(answer?: unknown) => void> = [];
    const refusals: Array<() => void> = [];
    let onConnect = () => {};
    const line = {
      connected,
      on: vi.fn((_event: string, listen: () => void) => void (onConnect = listen)),
      emit: vi.fn(),
      emitWithAck: vi.fn((..._args: unknown[]) => new Promise((done, fail) => void (answers.push(done), refusals.push(() => fail(new Error("lost")))))),
    };
    const release = vi.fn();
    const want = vi.fn(() => release);
    const teller = new CountedTeller(counted, line as never, want);
    return { counted, line, teller, want, release, answers, refusals, connect: () => ((line.connected = true), onConnect()) };
  };

  it("nothing before a yes, and nothing after a no", () => {
    const { counted, teller, line, want, connect } = setUp();
    teller.inGame();
    counted.say(false);
    teller.inGame();
    teller.forget();
    connect();
    expect(line.emit).not.toHaveBeenCalled();
    expect(line.emitWithAck).not.toHaveBeenCalled();
    expect(want).not.toHaveBeenCalled();
  });

  it("after a yes the number, when they are in a game", () => {
    const { counted, teller, line, connect } = setUp();
    counted.say(true);
    connect();
    expect(line.emit).not.toHaveBeenCalled();
    teller.inGame();
    expect(line.emit.mock.calls).toEqual([["player:counted", newestNumber(1)]]);
  });

  it("to forget the number: connects for it, waits for the answer, then lets go", async () => {
    const { counted, teller, line, want, release, answers, connect } = setUp(false);
    counted.say(true);
    counted.say(false);
    teller.forget();
    expect(want).toHaveBeenCalledTimes(1);
    expect(line.emitWithAck).not.toHaveBeenCalled();
    connect();
    teller.forget();
    expect(line.emitWithAck.mock.calls).toEqual([["player:forget", newestNumber(1)]]);
    release.mockClear();
    expect([counted.toForget.length, release.mock.calls.length]).toEqual([1, 0]);
    answers[0]!({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect([counted.toForget.length, release.mock.calls.length]).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(LONGEST_FORGET_MS);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("again at the next connection, when the answer never came or it was refused", async () => {
    const { counted, teller, line, release, answers, refusals, connect } = setUp();
    counted.say(true);
    counted.say(false);
    teller.forget();
    refusals[0]!();
    await vi.advanceTimersByTimeAsync(LONGEST_FORGET_MS);
    expect([counted.toForget.length, release.mock.calls.length]).toEqual([1, 1]);
    connect();
    answers[1]!({ ok: false });
    await vi.advanceTimersByTimeAsync(0);
    connect();
    expect(line.emitWithAck).toHaveBeenCalledTimes(3);
    answers[2]!({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(counted.toForget).toEqual([]);
  });
});
