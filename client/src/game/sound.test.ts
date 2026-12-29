import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomTumble } from "./diceTumble.js";
import { jailerTrip } from "./jailer.js";
import { FETCH_PACE, vanTrip } from "./policeVan.js";

/** A pretend browser audio: it notes when each sound source starts, and whether it can still be heard. */
class FakeAudio {
  static made: FakeAudio[] = [];
  static allowed = true;
  state = "suspended";
  currentTime = 5;
  sampleRate = 100;
  destination = { name: "speakers" };
  started: { at: number; heard: () => boolean }[] = [];
  private waiting: (() => void)[] = [];

  constructor() {
    FakeAudio.made.push(this);
    if (FakeAudio.allowed) this.state = "running";
  }
  resume() {
    return new Promise<void>((done) => (FakeAudio.allowed ? this.wake(done) : this.waiting.push(() => this.wake(done))));
  }
  private wake(done: () => void) {
    this.state = "running";
    done();
  }
  /** The player clicks: the browser now allows sound. */
  click() {
    this.waiting.forEach((run) => run());
  }

  private param() {
    const param = { value: 1, setValueAtTime: () => param, linearRampToValueAtTime: (v: number) => ((param.value = v), param), exponentialRampToValueAtTime: () => param, cancelScheduledValues: () => param };
    return param;
  }
  private node(extra: object = {}) {
    const node = { next: null as any, connect: (to: any) => (node.next = to), disconnect: () => (node.next = null), ...extra };
    return node;
  }
  private source(extra: object = {}) {
    const node: any = this.node(extra);
    const heard = () => {
      let at = node;
      while (at && at !== this.destination) {
        if (at.gain?.value === 0) return false;
        at = at.next;
      }
      return at === this.destination;
    };
    node.start = (at: number) => this.started.push({ at, heard });
    node.stop = () => {};
    return node;
  }
  createGain = () => this.node({ gain: this.param() });
  createBiquadFilter = () => this.node({ frequency: this.param(), Q: this.param() });
  createOscillator = () => this.source({ frequency: this.param() });
  createBufferSource = () => this.source();
  createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
}

/** A page just opened: the module keeps its audio between calls, so each test loads it afresh. */
async function openPage(saved: Record<string, string> = {}) {
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => void (saved[key] = value) });
  return { ...(await import("./sound.js")), saved };
}
const audio = () => FakeAudio.made[0]!;
const settle = () => Promise.resolve().then(() => {});

beforeEach(() => {
  FakeAudio.made = [];
  FakeAudio.allowed = true;
  vi.stubGlobal("AudioContext", FakeAudio);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sound", () => {
  it("is on until it is switched off, and the choice is kept", async () => {
    const page = await openPage();
    expect(page.soundOn()).toBe(true);
    page.setSoundOn(false);
    expect((await openPage(page.saved)).soundOn()).toBe(false);
  });

  it("stays off in a browser that can't save the choice", async () => {
    const page = await openPage();
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } });
    page.setSoundOn(false);
    expect(page.soundOn()).toBe(false);
  });

  it("plays nothing at all when it is off", async () => {
    const page = await openPage({ "boardGame.sound": "off" });
    page.playSound("turn");
    page.playDice(randomTumble([1, 2], [3, 4]));
    page.playDiceDown();
    page.startVanSound().stop();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it("switched off stops what is playing and what is still to come", async () => {
    const page = await openPage();
    page.playDice(randomTumble([1, 2], [3, 4]));
    page.startVanSound();
    const heard = () => audio().started.filter((source) => source.heard()).length;
    // All but the siren's wobble and the engine's beat, which move a pitch or a volume and are not heard themselves.
    expect(heard()).toBe(audio().started.length - 2);
    page.setSoundOn(false);
    expect(heard()).toBe(0);
  });

  it("is heard again after it is switched on, with a sound to say so", async () => {
    const page = await openPage();
    page.setSoundOn(false);
    page.setSoundOn(true);
    expect(audio().started.length).toBeGreaterThan(0);
    expect(audio().started.every((source) => source.heard())).toBe(true);
  });

  it("knocks exactly when a die touches the table", async () => {
    const page = await openPage();
    const tumble = randomTumble([1, 2], [3, 4]);
    page.playDice(tumble);
    const touches = tumble.flatMap((die) => [...die.hits, ...die.drops]).map((ms) => 5 + ms / 1000);
    expect([...new Set(audio().started.map((source) => source.at))].sort()).toEqual([...new Set(touches)].sort());
  });

  it("drops what came before the player's first click, instead of playing it all then", async () => {
    FakeAudio.allowed = false;
    const page = await openPage();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    page.playSound("gain");
    page.startVanSound();
    now = 5000;
    page.playSound("turn");
    audio().click();
    await settle();
    const { started } = audio();
    expect(started).toHaveLength(2); // the two notes of "turn", asked for by the click
    page.playSound("gain");
    expect(started.length).toBeGreaterThan(2);
  });

  it("quietens the police van's road while it waits, and fades it all out", async () => {
    const page = await openPage();
    const van = page.startVanSound();
    const heard = () => audio().started.filter((source) => source.heard()).length;
    const driving = heard();
    van.drive(false);
    expect(heard()).toBe(driving - 1);
    van.drive(true);
    expect(heard()).toBe(driving);
    van.stop();
    expect(heard()).toBe(0);
  });

  it("plans the jailer's whole trip as he sets off, and is quiet at once when it is cut short", async () => {
    const page = await openPage();
    const trip = jailerTrip(vanTrip(30, "ann", FETCH_PACE.kingdom));
    const jailer = page.startJailerSound(trip, false);
    const starts = audio().started.map((source) => source.at);
    expect(Math.min(...starts)).toBe(5);
    expect(starts).toContain(5 + trip.hops[0]!.end / 1000);
    expect(Math.max(...starts)).toBeLessThan(5 + trip.ms / 1000 + 0.5);
    expect(audio().started.every((source) => source.heard())).toBe(true);
    jailer.stop();
    expect(audio().started.some((source) => source.heard())).toBe(false);
  });

  it("leaves a browser without audio alone", async () => {
    const page = await openPage();
    vi.stubGlobal("AudioContext", undefined);
    expect(() => page.playSound("turn")).not.toThrow();
  });
});
