import { describe, expect, it, vi } from "vitest";
import { TERMS_KEY, TERMS_VERSION, TermsQuestion, hasAccepted } from "./terms.js";

const store = (value?: string) => {
  const items = new Map(value === undefined ? [] : [[TERMS_KEY, value]]);
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, to: string) => void items.set(key, to), removeItem: (key: string) => void items.delete(key) };
};
function question(kept: ReturnType<typeof store> | null) {
  const shown: boolean[] = [];
  return { shown, terms: new TermsQuestion(kept, (open) => void shown.push(open)) };
}

describe("accepting the terms", () => {
  it("is asked once, waits for the answer, and is remembered for the next visit", async () => {
    const kept = store();
    const { terms, shown } = question(kept);
    const going = terms.ask();
    expect(shown).toEqual([true]);
    terms.answer(true);
    expect(await going).toBe(true);
    expect(await terms.ask()).toBe(true);
    expect(shown).toEqual([true, false]);
    expect(await question(kept).terms.ask()).toBe(true);
  });

  it("saying no stops what they pressed, keeps nothing, and the next press asks again", async () => {
    const kept = store();
    const { terms, shown } = question(kept);
    const going = terms.ask();
    terms.answer(false);
    expect(await going).toBe(false);
    expect(hasAccepted(kept)).toBe(false);
    void terms.ask();
    expect(shown).toEqual([true, false, true]);
  });

  it("tells of a yes only as it is given: not of a no, nor of one from an earlier visit", async () => {
    const kept = store();
    const agreed = vi.fn();
    const terms = new TermsQuestion(kept, () => {}, agreed);
    void terms.ask();
    terms.answer(false);
    expect(agreed).not.toHaveBeenCalled();
    void terms.ask();
    terms.answer(true);
    expect(agreed).toHaveBeenCalledTimes(1);
    await terms.ask();
    await new TermsQuestion(kept, () => {}, agreed).ask();
    expect(agreed).toHaveBeenCalledTimes(1);
  });

  it("is asked again when the terms have changed", () => {
    expect(hasAccepted(store("2020-01-01"))).toBe(false);
    expect(hasAccepted(store(TERMS_VERSION))).toBe(true);
  });

  it("holds for this visit when nothing can be kept", async () => {
    const full = { ...store(), setItem: () => { throw new Error("full"); } };
    for (const kept of [null, full]) {
      const { terms } = question(kept);
      const going = terms.ask();
      terms.answer(true);
      expect(await going).toBe(true);
      expect(await terms.ask()).toBe(true);
    }
  });
});
