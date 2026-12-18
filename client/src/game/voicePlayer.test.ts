import { describe, expect, it } from "vitest";
import { VoicePlayer, type SpokenMessage, type VoiceOutput } from "./voicePlayer.js";

const from = (name: string): SpokenMessage => ({ name, audio: new Uint8Array([1]), mime: "audio/webm" });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A player with a pretend browser: what it was asked to do, and ways to end a message or click. */
function setUp() {
  const did: string[] = [];
  const fake = {
    on: true,
    refuse: null as string | null,
    end: () => {},
    click: null as (() => void) | null,
  };
  const start = async (what: string) => {
    did.push(what);
    if (fake.refuse) throw new DOMException("no", fake.refuse);
  };
  const output: VoiceOutput = {
    play: (message, onEnd) => {
      fake.end = onEnd;
      return start(`play ${message.name}`);
    },
    pause: () => void did.push("pause"),
    resume: () => start("resume"),
    stop: () => void did.push("stop"),
    onNextGesture: (run) => {
      fake.click = run;
      return () => {
        fake.click = null;
      };
    },
    soundOn: () => fake.on,
  };
  return { player: new VoicePlayer(output), did, fake };
}

describe("voice messages that play by themselves", () => {
  it("play one after another, never two at once", () => {
    const { player, did, fake } = setUp();
    player.add(from("Ann"));
    player.add(from("Ben"));
    expect(did).toEqual(["play Ann"]);
    expect(player.status()).toEqual({ name: "Ann", blocked: false });
    fake.end();
    expect(did).toEqual(["play Ann", "stop", "play Ben"]);
    fake.end();
    expect(player.status()).toBeNull();
  });

  it("stay silent with the sound off", () => {
    const { player, did, fake } = setUp();
    fake.on = false;
    player.add(from("Ann"));
    expect(did).toEqual([]);
  });

  it("pause while something holds them, and go on from there", () => {
    const { player, did } = setUp();
    player.add(from("Ann"));
    const recording = player.hold();
    const byHand = player.hold();
    recording();
    recording();
    expect(did).toEqual(["play Ann", "pause"]);
    byHand();
    expect(did).toEqual(["play Ann", "pause", "resume"]);
  });

  it("wait for the hold to end when they arrive during it", () => {
    const { player, did } = setUp();
    const release = player.hold();
    player.add(from("Ann"));
    expect(did).toEqual([]);
    release();
    expect(did).toEqual(["play Ann"]);
  });

  it("wait for a click when the browser refuses sound", async () => {
    const { player, did, fake } = setUp();
    fake.refuse = "NotAllowedError";
    player.add(from("Ann"));
    await settle();
    expect(player.status()).toEqual({ name: "Ann", blocked: true });
    fake.refuse = null;
    fake.click!();
    await settle();
    expect(did).toEqual(["play Ann", "resume"]);
    expect(player.status()).toEqual({ name: "Ann", blocked: false });
  });

  it("go past one this browser can't play", async () => {
    const { player, did, fake } = setUp();
    fake.refuse = "NotSupportedError";
    player.add(from("Ann"));
    fake.refuse = null;
    player.add(from("Ben"));
    await settle();
    expect(did).toEqual(["play Ann", "stop", "play Ben"]);
  });

  it("can be skipped, and are forgotten on leaving", () => {
    const { player, did } = setUp();
    for (const name of ["Ann", "Ben", "Cal"]) player.add(from(name));
    player.skip();
    expect(player.status()?.name).toBe("Ben");
    player.clear();
    expect(player.status()).toBeNull();
    expect(did).toEqual(["play Ann", "stop", "play Ben", "stop"]);
  });
});
