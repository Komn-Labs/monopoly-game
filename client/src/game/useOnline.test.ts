/** What the device says about being online: listening, and stopping. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { onlineNow, subscribeOnline } from "./useOnline.js";

afterEach(() => vi.unstubAllGlobals());

/** A window that keeps its listeners, so a test can send "online" and "offline" to it. */
function fakeWindow() {
  const listeners = new Map<string, Set<() => void>>();
  const window = {
    addEventListener: (type: string, listener: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener),
    removeEventListener: (type: string, listener: () => void) => void listeners.get(type)?.delete(listener),
  };
  vi.stubGlobal("window", window);
  return { send: (type: string) => listeners.get(type)?.forEach((listener) => listener()), count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0) };
}

describe("online or offline", () => {
  it("reads what the device says now", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(onlineNow()).toBe(false);
    vi.stubGlobal("navigator", { onLine: true });
    expect(onlineNow()).toBe(true);
  });

  it("is told when the internet goes and when it comes back, and stops listening when asked", () => {
    const win = fakeWindow();
    let told = 0;
    const stop = subscribeOnline(() => told++);
    win.send("offline");
    win.send("online");
    expect(told).toBe(2);
    stop();
    expect(win.count()).toBe(0);
    win.send("offline");
    expect(told).toBe(2);
  });
});
