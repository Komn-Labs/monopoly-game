import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_AGAIN_MS, LONGEST_UPDATE_MS, Updates } from "./updates.js";

class Worker extends EventTarget {
  state: string;
  readonly heard: unknown[] = [];
  constructor(state: string, private readonly onAsk: (ask: { ask: string }, ports?: MessagePort[]) => void = () => {}) {
    super();
    this.state = state;
  }
  postMessage(ask: { ask: string }, ports?: MessagePort[]) {
    this.heard.push(ask);
    this.onAsk(ask, ports);
  }
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

const setUp = () => {
  const registration = Object.assign(new EventTarget(), { installing: null as Worker | null, waiting: null as Worker | null, active: null as Worker | null, update: vi.fn(async () => {}) });
  const container = Object.assign(new EventTarget(), { getRegistration: vi.fn(async () => registration), register: vi.fn(async () => registration), ready: Promise.resolve(registration) });
  const reload = vi.fn();
  let now = 0;
  const updates = new Updates(container as unknown as ServiceWorkerContainer, reload, () => now);
  const takesOver = () => queueMicrotask(() => container.dispatchEvent(new Event("controllerchange")));
  return { registration, container, reload, updates, takesOver, later: (ms: number) => (now += ms) };
};
/** The one in use says when it forgot its page. */
const inUse = () => new Worker("activated", (ask, ports) => ask.ask === "forgetPage" && ports![0]!.postMessage("done"));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a new version", () => {
  it("is told of when it waits, but not the first one ever, which replaces nothing", async () => {
    const { updates, registration } = setUp();
    const told = vi.fn();
    updates.subscribe(told);
    await updates.start();
    const first = new Worker("installing");
    registration.installing = first;
    registration.dispatchEvent(new Event("updatefound"));
    registration.waiting = first;
    first.become("installed");
    expect(updates.waiting()).toBe(false);
    registration.active = inUse();
    told.mockClear();
    first.become("installed");
    expect(told).toHaveBeenCalled();
    expect(updates.waiting()).toBe(true);
  });

  it("is taken by a page that hears it is too old before it has started: reloading alone would open the kept old page again", async () => {
    const { updates, registration, takesOver, reload } = setUp();
    registration.active = inUse();
    registration.waiting = new Worker("installed", () => takesOver());
    await updates.update();
    expect(registration.waiting.heard).toEqual([{ ask: "takeOver" }]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("takes over when asked, and only then does the page open again", async () => {
    const { updates, registration, takesOver, reload } = setUp();
    registration.active = inUse();
    registration.waiting = new Worker("installed", () => takesOver());
    await updates.start();
    expect(reload).not.toHaveBeenCalled();
    await updates.update();
    expect(registration.waiting.heard).toEqual([{ ask: "takeOver" }]);
    expect(registration.active.heard).toEqual([]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("is waited for when it is still on its way", async () => {
    const { updates, registration, takesOver, reload } = setUp();
    registration.active = inUse();
    await updates.start();
    const coming = new Worker("installing", () => takesOver());
    registration.update.mockImplementation(async () => void (registration.installing = coming));
    const done = updates.update();
    await vi.advanceTimersByTimeAsync(5000);
    expect(reload).not.toHaveBeenCalled();
    coming.become("installed");
    await done;
    expect(coming.heard).toEqual([{ ask: "takeOver" }]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("that doesn't come, or doesn't take over, never opens the old page again: the next is the server's", async () => {
    for (const waiting of [null, new Worker("installed")]) {
      const { updates, registration, reload } = setUp();
      registration.active = inUse();
      registration.waiting = waiting;
      await updates.start();
      const done = updates.update();
      await vi.advanceTimersByTimeAsync(LONGEST_UPDATE_MS);
      vi.useRealTimers(); // The answer comes over a real message port.
      await done;
      vi.useFakeTimers();
      expect(registration.active.heard).toEqual([{ ask: "forgetPage" }]);
      expect(reload).toHaveBeenCalledOnce();
    }
  });

  it("is asked for when the page is looked at again, at most once an hour", async () => {
    const { updates, registration, later } = setUp();
    await updates.start();
    await updates.ask();
    expect(registration.update).not.toHaveBeenCalled();
    later(ASK_AGAIN_MS);
    await updates.ask();
    await updates.ask();
    expect(registration.update).toHaveBeenCalledOnce();
  });
});

describe("a browser without a service worker, or that refuses one", () => {
  it("plays on, and an update is a reload", async () => {
    const reload = vi.fn();
    const none = new Updates(undefined, reload);
    await none.start();
    await none.keep(["/assets/a.webp"]);
    expect(none.waiting()).toBe(false);
    await none.update();
    expect(reload).toHaveBeenCalledOnce();

    const { updates, container } = setUp();
    container.register.mockRejectedValue(new Error("SecurityError"));
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    await updates.start();
    expect(warned).toHaveBeenCalled();
    expect(updates.waiting()).toBe(false);
  });
});
