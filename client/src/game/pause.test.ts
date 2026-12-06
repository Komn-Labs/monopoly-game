import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPause } from "./pause.js";

describe("startPause", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ends when dismissed, before the time is up", async () => {
    const pause = startPause(6000);
    let ended: string | null = null;
    void pause.done.then((how) => (ended = how));

    await vi.advanceTimersByTimeAsync(1000);
    expect(ended).toBeNull();
    pause.dismiss();
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).toBe("dismissed");
  });

  it("ends by itself when the time is up", async () => {
    const pause = startPause(6000);
    let ended: string | null = null;
    void pause.done.then((how) => (ended = how));

    await vi.advanceTimersByTimeAsync(5999);
    expect(ended).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toBe("timeout");
  });

  it("ends only once, and clears its timer when dismissed", async () => {
    const pause = startPause(6000);
    pause.dismiss();
    pause.dismiss();
    expect(await pause.done).toBe("dismissed");
    expect(vi.getTimerCount()).toBe(0);
  });
});
