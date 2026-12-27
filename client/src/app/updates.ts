/**
 * The page's side of the service worker (worker.ts): starting it, telling when a new version waits, and changing to it (13.8).
 * A new version never takes over by itself while someone plays: it waits for "Update" (UpdateBar.tsx), or until every page of the
 * old one is closed. Only when the server no longer takes this version does the page change at once (OutdatedScreen).
 */
import type { Ask } from "./worker.js";

/** How long to wait for a new version before going to the server for the page itself. */
export const LONGEST_UPDATE_MS = 30_000;
/** A page left open for days asks again when it is looked at, but not at every look. */
export const ASK_AGAIN_MS = 60 * 60 * 1000;

export class Updates {
  private registration: ServiceWorkerRegistration | null = null;
  private readonly listeners = new Set<() => void>();
  private asked = 0;

  constructor(
    private readonly workers: ServiceWorkerContainer | undefined,
    private readonly reload: () => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Starts keeping the game on this phone. Where the browser can't, or won't (private windows), the game is as it was without. */
  async start(): Promise<void> {
    if (!this.workers) return;
    try {
      const registration = await this.workers.register("/sw.js", { updateViaCache: "none" });
      this.registration = registration;
      this.asked = this.now();
      registration.addEventListener("updatefound", () => this.follow(registration.installing));
      this.follow(registration.installing);
      this.tell();
    } catch (problem) {
      console.warn("The game isn't kept on this device:", problem);
    }
  }

  private follow(worker: ServiceWorker | null): void {
    worker?.addEventListener("statechange", () => this.tell());
  }

  private tell(): void {
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Whether a new version is here and waits. (Nothing waits the first time: there was none before it.) */
  waiting = (): boolean => !!this.registration?.waiting && !!this.registration.active;

  /** The page is looked at again: is there a new version? */
  async ask(): Promise<void> {
    if (!this.registration || this.now() - this.asked < ASK_AGAIN_MS) return;
    this.asked = this.now();
    // No connection: the next look asks.
    await this.registration.update().catch(() => {});
  }

  /** Asks the service worker to keep these too, for a game with no connection. */
  async keep(paths: string[]): Promise<void> {
    if (!this.registration) return;
    const { active } = await this.workers!.ready;
    active?.postMessage({ ask: "keep", paths } satisfies Ask);
  }

  /** Changes to the newest version and opens the page again: a room or a game goes on where it was. */
  async update(): Promise<void> {
    const { workers } = this;
    // The page opened from what is kept and heard at once that it is too old, before `start` had its turn: it has a service worker all the same.
    const registration = this.registration ?? (await workers?.getRegistration().catch(() => undefined));
    if (!registration || !workers) return this.reload();
    const changed = new Promise<true>((done) => workers.addEventListener("controllerchange", () => done(true), { once: true }));
    const worker = registration.waiting ?? (await this.newest(registration));
    worker?.postMessage({ ask: "takeOver" } satisfies Ask);
    const took = worker !== null && (await Promise.race([changed, pause(LONGEST_UPDATE_MS)])) === true;
    // Without it the old page would open again, for ever: the next one comes from the server.
    if (!took) await this.forgetPage(registration.active);
    this.reload();
  }

  /** The new version, once it is all here; null if there is none, or it doesn't come. */
  private async newest(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
    await registration.update().catch(() => {});
    const coming = registration.waiting ?? registration.installing;
    if (!coming) return null;
    const here = () => coming.state === "installed" || coming.state === "activating" || coming.state === "activated";
    if (!here()) {
      const settled = new Promise<void>((done) => coming.addEventListener("statechange", () => (here() || coming.state === "redundant") && done()));
      await Promise.race([settled, pause(LONGEST_UPDATE_MS)]);
    }
    return here() ? coming : null;
  }

  private async forgetPage(worker: ServiceWorker | null): Promise<void> {
    if (!worker) return;
    const { port1, port2 } = new MessageChannel();
    const done = new Promise((resolve) => (port1.onmessage = resolve));
    worker.postMessage({ ask: "forgetPage" } satisfies Ask, [port2]);
    await Promise.race([done, pause(3000)]);
  }
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
