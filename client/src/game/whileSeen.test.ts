/** What only a player looking at the page needs rests while nobody does (13.7). */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whileSeen } from "./whileSeen.js";

const page = Object.assign(new EventTarget(), { hidden: false });
const show = (seen: boolean) => {
  page.hidden = !seen;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  page.hidden = false;
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("rests while the page is hidden, and is done at once when it is seen again", () => {
  const act = vi.fn();
  const stop = whileSeen(250, act);
  vi.advanceTimersByTime(1000);
  expect(act).toHaveBeenCalledTimes(4);
  show(false);
  vi.advanceTimersByTime(60_000);
  expect(act).toHaveBeenCalledTimes(4);
  show(true);
  expect(act).toHaveBeenCalledTimes(5);
  vi.advanceTimersByTime(500);
  expect(act).toHaveBeenCalledTimes(7);
  stop();
  show(false);
  show(true);
  vi.advanceTimersByTime(1000);
  expect(act).toHaveBeenCalledTimes(7);
  expect(vi.getTimerCount()).toBe(0);
});

it("on a page opened behind another, waits until it is seen", () => {
  page.hidden = true;
  const act = vi.fn();
  whileSeen(250, act);
  vi.advanceTimersByTime(5000);
  expect(act).not.toHaveBeenCalled();
  show(true);
  expect(act).toHaveBeenCalledTimes(1);
});
