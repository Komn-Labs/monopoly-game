import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallMember, CallSignal } from "@game/shared";
import { LiveCall, type CallPage } from "./liveCall.js";

/** A pretend microphone: whether it is still on, and heard. */
class Mic {
  track = { enabled: true, on: true, stop: () => void (this.track.on = false) };
  getTracks = () => [this.track];
  getAudioTracks = () => [this.track];
}

/** A pretend WebRTC connection: "connected" once it has both descriptions and a way to the other. */
class Wire {
  signalingState = "stable";
  connectionState = "new";
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  ways: unknown[] = [];
  level = 0;
  onicecandidate: ((event: unknown) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: unknown) => void) | null = null;
  constructor(readonly config: RTCConfiguration) {}
  addTrack() {}
  getSenders = () => [];
  getReceivers = () => [{ getSynchronizationSources: () => [{ audioLevel: this.level }] }];
  createOffer = async ({ iceRestart }: { iceRestart: boolean }) => ({ type: "offer", sdp: iceRestart ? "again" : "first" });
  createAnswer = async () => ({ type: "answer", sdp: "yes" });
  setLocalDescription = async (description: { type: string; sdp: string }) => {
    this.localDescription = description;
    this.onicecandidate?.({ candidate: { candidate: `way to ${description.type}`, sdpMid: "0", sdpMLineIndex: 0 } });
    this.settle();
  };
  setRemoteDescription = async (description: { type: string; sdp: string }) => {
    this.remoteDescription = description;
    this.ontrack?.({ streams: [{}], track: {} });
    this.settle();
  };
  addIceCandidate = async (way: unknown) => {
    if (!this.remoteDescription) throw new Error("no description yet");
    this.ways.push(way);
    this.settle();
  };
  close = () => void (this.connectionState = this.signalingState = "closed");
  become(state: string) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
  private settle() {
    if (this.localDescription && this.remoteDescription && this.ways.length > 0 && this.connectionState === "new") this.become("connected");
  }
}

/** The server's part, and each player's page. */
function setUp() {
  let members: CallMember[] = [];
  let session = 0;
  const calls = new Map<string, LiveCall>();
  const sent: Array<{ from: string; to: number; signal: CallSignal }> = [];
  const tell = () => [...calls.values()].forEach((call) => call.onMembers(members));
  const drop = (id: string) => {
    members = members.filter((member) => member.id !== id);
    tell();
  };
  const player = (id: string, change: Partial<CallPage> = {}) => {
    const mics: Mic[] = [];
    const wires: Wire[] = [];
    const playing = new Set<object>();
    const page: CallPage = {
      join: async (muted) => {
        members = [...members.filter((member) => member.id !== id), { id, name: id, session: ++session, muted }];
        tell();
        return { ok: true, session, iceServers: [], relayOnly: false };
      },
      leave: () => drop(id),
      mute: (muted) => {
        members = members.map((member) => (member.id === id ? { ...member, muted } : member));
        tell();
      },
      signal: (to, signal) => {
        const mine = members.find((member) => member.id === id)!.session;
        sent.push({ from: id, to, signal });
        calls.get(members.find((member) => member.session === to)?.id ?? "")?.onSignal({ from: mine, signal });
      },
      microphone: async () => {
        mics.push(new Mic());
        return mics.at(-1) as unknown as MediaStream;
      },
      connection: (config) => {
        wires.push(new Wire(config));
        return wires.at(-1) as unknown as RTCPeerConnection;
      },
      play: () => {
        const voice = {};
        playing.add(voice);
        return () => playing.delete(voice);
      },
      loudness: () => ({ now: () => 0, stop: () => {} }),
      ...change,
    };
    const call = new LiveCall(page);
    calls.set(id, call);
    call.seated(id);
    return { call, mics, wires, playing, open: () => wires.filter((wire) => wire.connectionState !== "closed") };
  };
  return { player, sent, drop };
}

const settle = () => vi.advanceTimersByTimeAsync(300);
const links = (call: LiveCall) => call.view().people.map(({ name, link }) => `${name} ${link}`);

describe("the live chat", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("connects everyone who joined to everyone else, once, and the last to join calls", async () => {
    const { player, sent } = setUp();
    const [ann, ben, cal] = [player("Ann"), player("Ben"), player("Cal")];
    for (const one of [ann, ben, cal]) {
      await one.call.join();
      await settle();
    }
    for (const one of [ann, ben, cal]) {
      expect(links(one.call)).toEqual(["Ann ok", "Ben ok", "Cal ok"]);
      expect(one.open()).toHaveLength(2);
      expect(one.playing.size).toBe(2);
    }
    const offers = sent.filter(({ signal }) => "description" in signal && signal.description.type === "offer").map(({ from, to }) => `${from} ${to}`);
    expect(offers).toEqual(["Ben 1", "Cal 1", "Cal 2"]);
  });

  it("doesn't play a blocked player's voice, before or after it arrives, and plays it again once unblocked", async () => {
    const { player } = setUp();
    const [ann, ben, cal] = [player("Ann"), player("Ben"), player("Cal")];
    ann.call.setBlocked(new Set(["Ben"]));
    for (const one of [ann, ben, cal]) {
      await one.call.join();
      await settle();
    }
    // Only Ann hears less, and she still talks to both.
    expect([ann, ben, cal].map((one) => one.playing.size)).toEqual([1, 2, 2]);
    expect(ann.open()).toHaveLength(2);
    ann.open().forEach((wire) => (wire.level = 1));
    await settle();
    expect(ann.call.view().people.map(({ name, blocked, speaking }) => [name, blocked, speaking])).toEqual([["Ann", false, false], ["Ben", true, false], ["Cal", false, true]]);
    ann.call.setBlocked(new Set(["Ben", "Cal"]));
    expect(ann.playing.size).toBe(0);
    ann.call.setBlocked(new Set());
    expect(ann.playing.size).toBe(2);
    ann.call.leave();
    expect(ann.playing.size).toBe(0);
  });

  it("keeps ways to the other that come before the description", async () => {
    const { player } = setUp();
    const ann = player("Ann");
    await ann.call.join();
    ann.call.onMembers([{ id: "Ann", name: "Ann", session: 1, muted: false }, { id: "Ben", name: "Ben", session: 2, muted: false }]);
    const way = { candidate: "early", sdpMid: "0", sdpMLineIndex: 0 };
    ann.call.onSignal({ from: 2, signal: { candidates: [way] } });
    await settle();
    expect(ann.wires[0]!.ways).toEqual([]);
    ann.call.onSignal({ from: 2, signal: { description: { type: "offer", sdp: "first" } } });
    await settle();
    expect(ann.wires[0]!.ways).toEqual([way]);
  });

  it("keeps the microphone off until Join, and turns it off on Leave", async () => {
    const { player } = setUp();
    const [ann, ben] = [player("Ann"), player("Ben")];
    await ben.call.join();
    expect(ann.mics).toHaveLength(0);
    expect(ann.call.view()).toMatchObject({ status: "out", people: [{ name: "Ben" }] });
    await ann.call.join();
    await settle();
    ann.call.leave();
    expect(ann.mics[0]!.track.on).toBe(false);
    expect(ann.call.view().status).toBe("out");
    for (const one of [ann, ben]) {
      expect(one.open()).toEqual([]);
      expect(one.playing.size).toBe(0);
    }
  });

  it("turns the microphone off if the player left while the browser was asking for it", async () => {
    const { player } = setUp();
    const mic = new Mic();
    let allow = () => {};
    const ann = player("Ann", { microphone: () => new Promise((done) => (allow = () => done(mic as unknown as MediaStream))) });
    const joining = ann.call.join();
    ann.call.leave();
    allow();
    await joining;
    expect(mic.track.on).toBe(false);
    expect(ann.call.view()).toMatchObject({ status: "out", people: [] });
  });

  it("mutes the microphone itself, and tells the others", async () => {
    const { player } = setUp();
    const [ann, ben] = [player("Ann"), player("Ben")];
    await ann.call.join();
    ann.call.setMuted(true);
    expect(ann.mics[0]!.track.enabled).toBe(false);
    expect(ben.call.view().people[0]).toMatchObject({ name: "Ann", muted: true });
    ann.call.setMuted(false);
    expect(ann.mics[0]!.track.enabled).toBe(true);
    expect(ben.call.view().people[0]!.muted).toBe(false);
  });

  it("comes back by itself after a lost connection, still muted, with the same microphone", async () => {
    const { player, drop } = setUp();
    const [ann, ben] = [player("Ann"), player("Ben")];
    await ann.call.join();
    await ben.call.join();
    ben.call.setMuted(true);
    await settle();
    ben.call.disconnected();
    drop("Ben");
    expect(ben.call.view().status).toBe("joining");
    expect([ann.open(), ben.open()]).toEqual([[], []]);
    ben.call.seated("Ben");
    await settle();
    expect(ben.call.view()).toMatchObject({ status: "in", muted: true });
    expect(links(ann.call)).toEqual(["Ann ok", "Ben ok"]);
    expect(ann.call.view().people[1]!.muted).toBe(true);
    expect(ben.mics).toHaveLength(1);
    expect(ben.mics[0]!.track).toMatchObject({ on: true, enabled: false });
  });

  it("ends when the player is out of the room", async () => {
    const { player } = setUp();
    const ann = player("Ann");
    await ann.call.join();
    ann.call.left();
    expect(ann.mics[0]!.track.on).toBe(false);
    expect(ann.call.view()).toEqual({ status: "out", muted: false, people: [], problem: null });
    await ann.call.join();
    expect(ann.mics).toHaveLength(1);
  });

  it("says why it can't: a blocked microphone, or the server's reason, with the microphone off", async () => {
    const { player } = setUp();
    const ann = player("Ann", { microphone: async () => Promise.reject(new DOMException("no", "NotAllowedError")) });
    await ann.call.join();
    expect(ann.call.view()).toMatchObject({ status: "out", problem: expect.stringContaining("blocked") });
    const ben = player("Ben", { join: async () => ({ ok: false, error: { code: "not-allowed", message: "Not here" } }) });
    await ben.call.join();
    expect(ben.call.view()).toMatchObject({ status: "out", problem: "Not here" });
    expect(ben.mics[0]!.track.on).toBe(false);
  });

  it("looks for a new way when the way is lost, from the side that called", async () => {
    const { player, sent } = setUp();
    const [ann, ben] = [player("Ann"), player("Ben")];
    await ann.call.join();
    await ben.call.join();
    await settle();
    sent.length = 0;
    for (const one of [ann, ben]) one.wires[0]!.become("failed");
    expect(links(ann.call)).toEqual(["Ann ok", "Ben failed"]);
    await settle();
    const offers = sent.filter(({ signal }) => "description" in signal && signal.description.type === "offer");
    expect(offers).toMatchObject([{ from: "Ben", signal: { description: { sdp: "again" } } }]);
  });

  it("uses only the relay where the server says so", async () => {
    const { player } = setUp();
    const servers = [{ urls: ["turn:relay"], username: "u", credential: "p" }];
    const ann = player("Ann", { join: async () => ({ ok: true, session: 9, iceServers: servers, relayOnly: true }) });
    await ann.call.join();
    ann.call.onMembers([{ id: "Ann", name: "Ann", session: 9, muted: false }, { id: "Ben", name: "Ben", session: 3, muted: false }]);
    expect(ann.wires[0]!.config).toEqual({ iceServers: servers, iceTransportPolicy: "relay" });
  });

  it("shows who is speaking, and for a moment after; never someone muted", async () => {
    const { player } = setUp();
    const [ann, ben] = [player("Ann"), player("Ben")];
    await ann.call.join();
    await ben.call.join();
    await settle();
    const speaking = () => ann.call.view().people.filter((one) => one.speaking).map((one) => one.name);
    expect(speaking()).toEqual([]);
    ann.wires[0]!.level = 0.2;
    await settle();
    expect(speaking()).toEqual(["Ben"]);
    ben.call.setMuted(true);
    expect(speaking()).toEqual([]);
    ben.call.setMuted(false);
    ann.wires[0]!.level = 0;
    await vi.advanceTimersByTimeAsync(1000);
    expect(speaking()).toEqual([]);
  });
});
