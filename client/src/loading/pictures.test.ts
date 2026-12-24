/** The pictures fetched before the first page: which they are, and that they can never lock anyone out. */
import { readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOKENS } from "../board/PlayerToken.js";
import { motionPictures } from "../themes/look.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { AT_ONCE, LONGEST_WAIT_MS, TRIES, fetchAll, picturesWait } from "./pictures.js";

const urls = Array.from({ length: 20 }, (_, i) => `picture-${i}`);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("Model city's list", () => {
  const { pictures } = LOOKS.city;
  const has = (file: string) => pictures.some((url) => url.includes(file));

  it("has every card, coin and still figure, the board's frame and the van", () => {
    for (const folder of ["cards", "coins", "figures"]) {
      const files = readdirSync(new URL(`../themes/city/art/${folder}`, import.meta.url)).filter((file) => file.endsWith(".webp"));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) expect(has(`${folder}/${file}`), `${folder}/${file}`).toBe(true);
    }
    expect(has("board-frame.webp")).toBe(true);
    expect(has("van.webp")).toBe(true);
  });

  it("leaves out the big sheets of the pieces that walk", () => {
    const sheets = TOKENS.flatMap(({ name }) => {
      const motions = LOOKS.city.motions(name);
      return motions ? motionPictures(motions) : [];
    });
    expect(sheets.length).toBeGreaterThan(0);
    for (const sheet of sheets) expect(pictures).not.toContain(sheet);
  });
});

describe("fetching them", () => {
  it("asks for each once, a few at a time", async () => {
    let going = 0;
    let most = 0;
    const asked: string[] = [];
    const done = vi.fn();
    const all = fetchAll(
      urls,
      async (url) => {
        asked.push(url);
        most = Math.max(most, ++going);
        await new Promise((resolve) => setTimeout(resolve, 10));
        going--;
      },
      done,
    );
    await vi.runAllTimersAsync();
    await all;
    expect(asked).toEqual(urls);
    expect(most).toBe(AT_ONCE);
    expect(done).toHaveBeenCalledTimes(urls.length);
  });

  it("asks again for one that fails, then goes on without it", async () => {
    const asked = new Map<string, number>();
    const done = vi.fn();
    const all = fetchAll(
      urls,
      async (url) => {
        const times = (asked.get(url) ?? 0) + 1;
        asked.set(url, times);
        if (url === "picture-3" || (url === "picture-5" && times === 1)) throw new Error("lost");
      },
      done,
    );
    await vi.runAllTimersAsync();
    await all;
    expect(asked.get("picture-3")).toBe(TRIES);
    expect(asked.get("picture-5")).toBe(2);
    expect(asked.get("picture-4")).toBe(1);
    expect(done).toHaveBeenCalledTimes(urls.length);
  });
});

describe("the wait", () => {
  it("counts them, and is over when the last has come", async () => {
    const arrive: Array<() => void> = [];
    const wait = picturesWait(() => ["a", "b", "a"], () => new Promise((resolve) => arrive.push(resolve)));
    const told = vi.fn();
    wait.subscribe(told);
    wait.start();
    // A second page asking (or React's strict mode) doesn't fetch them again, nor is a picture fetched twice.
    wait.start();
    expect(arrive).toHaveLength(2);
    expect(wait.now()).toEqual({ done: 0, total: 2, ready: false });
    arrive[0]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.now()).toEqual({ done: 1, total: 2, ready: false });
    arrive[1]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.now()).toEqual({ done: 2, total: 2, ready: true });
    expect(told).toHaveBeenCalled();
  });

  it("lets people in after ten seconds, even if a picture never comes", async () => {
    const wait = picturesWait(() => ["a"], () => new Promise(() => {}));
    wait.start();
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS - 1);
    expect(wait.now().ready).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(wait.now().ready).toBe(true);
  });
});
