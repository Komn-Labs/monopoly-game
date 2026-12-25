/**
 * The room's live chat: players who joined hear each other at once, like a
 * phone call (SPEC.md Part 2, C3). Each browser sends its voice straight to
 * every other one in the call (WebRTC), or through a relay when it must; the
 * server only says who is in it and passes on how to connect.
 *
 * It belongs to the page, not to the chat panel, so closing the chat on a
 * phone doesn't end it. The microphone is on only from Join until Leave. A
 * reload ends it: the player presses Join again.
 */
import type { CallCandidate, CallJoined, CallMember, CallSignal, PlayerId, Reply } from "@game/shared";
import { socket } from "../socket.js";
import { microphoneProblem } from "./voiceRecorder.js";

/** Someone in the call, as this screen shows them. */
export interface CallPerson {
  id: PlayerId;
  name: string;
  muted: boolean;
  speaking: boolean;
  /** This player has blocked them: their voice isn't played here. */
  blocked: boolean;
  /** Whether their voice can reach this browser: still connecting, or it couldn't. */
  link: "ok" | "connecting" | "failed";
}

export interface CallView {
  /** "joining" is also: getting back in after the connection to the server was lost. */
  status: "out" | "joining" | "in";
  muted: boolean;
  people: readonly CallPerson[];
  problem: string | null;
}

/** What the call needs from the page (given, so it can be tested without a browser). */
export interface CallPage {
  join: (muted: boolean) => Promise<Reply<CallJoined>>;
  leave: () => void;
  mute: (muted: boolean) => void;
  signal: (to: number, signal: CallSignal) => void;
  microphone: () => Promise<MediaStream>;
  connection: (config: RTCConfiguration) => RTCPeerConnection;
  /** Plays a voice; returns a way to stop. */
  play: (voice: MediaStream) => () => void;
  /** How loud this player's own microphone is (0 to 1), and a way to stop listening. */
  loudness: (microphone: MediaStream) => { now: () => number; stop: () => void };
}

/** A browser at the other end. */
interface Peer {
  id: PlayerId;
  /** Their voice, once it arrives; played unless they are blocked. */
  voice: MediaStream | null;
  connection: RTCPeerConnection;
  /** This browser calls the other; the other only answers. */
  calls: boolean;
  /** What arrived is handled in order, one after the other. */
  work: Promise<void>;
  /** Ways to reach them that came before their description. */
  early: CallCandidate[];
  /** Ways to reach this browser, sent together a moment later: fewer messages. */
  found: CallCandidate[];
  sending: ReturnType<typeof setTimeout> | undefined;
  quiet: () => void;
}

/** Louder than this counts as speaking, and for this long after. */
const SPEAKING = 0.015;
const SPEAKING_FOR_MS = 500;
const LISTEN_EVERY_MS = 200;
const TOGETHER_MS = 100;
/** The server takes at most 30 at once. */
const MOST_TOGETHER = 20;
/** Clear for speech; a browser left to choose may take more, which six players' upload would feel. */
const BITS_PER_SECOND = 32_000;

export class LiveCall {
  private status: CallView["status"] = "out";
  private muted = false;
  private problem: string | null = null;
  private members: CallMember[] = [];
  private me: PlayerId | null = null;
  /** The server knows this tab's seat: not while the connection is lost, or before the seat is taken again. */
  private here = false;
  private joined: CallJoined | null = null;
  private microphone: MediaStream | null = null;
  private own: { now: () => number; stop: () => void } | null = null;
  private readonly peers = new Map<number, Peer>();
  /** When each session was last heard speaking. */
  private readonly heard = new Map<number, number>();
  private blocked: ReadonlySet<PlayerId> = new Set();
  private listening: ReturnType<typeof setInterval> | undefined;
  /** Goes up whenever what is in progress no longer counts. */
  private attempt = 0;
  private shown: CallView = { status: "out", muted: false, people: [], problem: null };
  private readonly listeners = new Set<() => void>();

  constructor(private readonly page: CallPage) {}

  view = (): CallView => this.shown;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The player presses Join. */
  join = async (): Promise<void> => {
    if (this.status !== "out" || this.me === null) return;
    const attempt = ++this.attempt;
    this.status = "joining";
    this.muted = false;
    this.problem = null;
    this.changed();
    let microphone: MediaStream;
    try {
      microphone = await this.page.microphone();
    } catch (error) {
      if (attempt === this.attempt) this.end(microphoneProblem(error));
      return;
    }
    // They left, or lost the room, while the browser was asking.
    if (attempt !== this.attempt) return microphone.getTracks().forEach((track) => track.stop());
    this.microphone = microphone;
    this.own = this.page.loudness(microphone);
    if (this.here) await this.enter();
  };

  /** The player presses Leave. */
  leave = (): void => {
    if (this.status === "out") return;
    this.page.leave();
    this.end(null);
  };

  setMuted = (muted: boolean): void => {
    this.muted = muted;
    this.microphone?.getAudioTracks().forEach((track) => (track.enabled = !muted));
    if (this.status === "in") this.page.mute(muted);
    this.changed();
  };

  /** Whose voices this player doesn't want to hear. Nobody else is told. */
  setBlocked = (blocked: ReadonlySet<PlayerId>): void => {
    const before = this.blocked;
    this.blocked = blocked;
    for (const peer of this.peers.values()) if (before.has(peer.id) !== blocked.has(peer.id)) this.hear(peer);
    this.changed();
  };

  /** Plays their voice, or stops it if they are blocked. */
  private hear(peer: Peer): void {
    peer.quiet();
    peer.quiet = peer.voice && !this.blocked.has(peer.id) ? this.page.play(peer.voice) : () => {};
  }

  /** This tab has a seat, or has it again after a lost connection: then the call goes on. */
  seated(me: PlayerId): void {
    this.me = me;
    this.here = true;
    if (this.status === "joining" && this.microphone) void this.enter();
  }

  /** The connection to the server is lost: the server takes this player out of the call, until `seated`. */
  disconnected(): void {
    this.here = false;
    this.members = [];
    if (this.status !== "out") {
      if (!this.microphone) return this.end(null);
      this.attempt += 1;
      this.status = "joining";
      this.hangUpAll();
    }
    this.changed();
  }

  /** Out of the room. */
  left(): void {
    this.me = null;
    this.here = false;
    this.members = [];
    this.end(null);
  }

  /** From the server: who is in the call now. */
  onMembers = (members: CallMember[]): void => {
    this.members = members;
    this.connect();
    this.changed();
  };

  /** From another browser in the call. */
  onSignal = ({ from, signal }: { from: number; signal: CallSignal }): void => {
    const peer = this.peers.get(from);
    if (peer) this.then(peer, () => this.take(from, peer, signal));
  };

  private async enter(): Promise<void> {
    const attempt = ++this.attempt;
    let reply: Reply<CallJoined>;
    try {
      reply = await this.page.join(this.muted);
    } catch {
      return; // The connection was lost: `disconnected` and `seated` go on from here.
    }
    if (attempt !== this.attempt) {
      // Left while the server was answering; a lost connection has done it already.
      if (reply.ok && this.status === "out") this.page.leave();
      return;
    }
    if (!reply.ok) return this.end(reply.error.message);
    this.joined = reply;
    this.status = "in";
    this.listening = setInterval(this.listen, LISTEN_EVERY_MS);
    this.connect();
    this.changed();
  }

  /** One connection to everyone else in the call, and none to anyone who isn't. */
  private connect(): void {
    if (!this.joined) return;
    const others = new Map(this.members.filter((member) => member.id !== this.me).map((member) => [member.session, member.id]));
    for (const session of [...this.peers.keys()]) if (!others.has(session)) this.hangUp(session);
    for (const [session, id] of others) if (!this.peers.has(session)) this.call(session, id, this.joined);
  }

  private call(session: number, id: PlayerId, { iceServers, relayOnly, session: mine }: CallJoined): void {
    const connection = this.page.connection({ iceServers, iceTransportPolicy: relayOnly ? "relay" : "all" });
    // Whoever joined last calls, so the two never call each other at once.
    const peer: Peer = { id, voice: null, connection, calls: mine > session, work: Promise.resolve(), early: [], found: [], sending: undefined, quiet: () => {} };
    this.peers.set(session, peer);
    for (const track of this.microphone!.getAudioTracks()) connection.addTrack(track, this.microphone!);
    connection.ontrack = ({ streams, track }) => {
      peer.voice = streams[0] ?? new MediaStream([track]);
      this.hear(peer);
    };
    connection.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate) return;
      peer.found.push({ candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex });
      peer.sending ??= setTimeout(() => {
        peer.sending = undefined;
        while (peer.found.length > 0) this.page.signal(session, { candidates: peer.found.splice(0, MOST_TOGETHER) });
      }, TOGETHER_MS);
    };
    connection.onconnectionstatechange = () => {
      // The way between them is gone (another network, say): look for a new one.
      if (connection.connectionState === "failed" && peer.calls) this.then(peer, () => this.offer(session, peer, true));
      if (connection.connectionState === "connected") void limitSending(connection);
      this.changed();
    };
    if (peer.calls) this.then(peer, () => this.offer(session, peer, false));
  }

  private async offer(session: number, { connection }: Peer, iceRestart: boolean): Promise<void> {
    await connection.setLocalDescription(await connection.createOffer({ iceRestart }));
    this.describe(session, connection);
  }

  private async take(session: number, peer: Peer, signal: CallSignal): Promise<void> {
    const { connection } = peer;
    if ("candidates" in signal) {
      if (!connection.remoteDescription) return void peer.early.push(...signal.candidates);
      for (const candidate of signal.candidates) await connection.addIceCandidate(candidate);
      return;
    }
    await connection.setRemoteDescription(signal.description);
    for (const candidate of peer.early.splice(0)) await connection.addIceCandidate(candidate);
    if (signal.description.type !== "offer") return;
    await connection.setLocalDescription(await connection.createAnswer());
    this.describe(session, connection);
  }

  private describe(session: number, { localDescription }: RTCPeerConnection): void {
    if (localDescription?.type === "offer" || localDescription?.type === "answer") {
      this.page.signal(session, { description: { type: localDescription.type, sdp: localDescription.sdp } });
    }
  }

  /** After what is already being done for this peer; what fails because they hung up meanwhile doesn't matter. */
  private then(peer: Peer, step: () => Promise<void>): void {
    peer.work = peer.work.then(step).catch((error: unknown) => {
      if (peer.connection.signalingState !== "closed") console.warn("Live chat:", error);
    });
  }

  private hangUp(session: number): void {
    const peer = this.peers.get(session);
    if (!peer) return;
    this.peers.delete(session);
    this.heard.delete(session);
    clearTimeout(peer.sending);
    peer.quiet();
    peer.connection.onconnectionstatechange = peer.connection.onicecandidate = peer.connection.ontrack = null;
    peer.connection.close();
  }

  private hangUpAll(): void {
    for (const session of [...this.peers.keys()]) this.hangUp(session);
    clearInterval(this.listening);
    this.heard.clear();
    this.joined = null;
  }

  /** Out of the call, with the microphone off. */
  private end(problem: string | null): void {
    this.attempt += 1;
    this.hangUpAll();
    this.own?.stop();
    this.own = null;
    this.microphone?.getTracks().forEach((track) => track.stop());
    this.microphone = null;
    this.status = "out";
    this.muted = false;
    this.problem = problem;
    this.changed();
  }

  /** Notes who is speaking now. */
  private listen = (): void => {
    const now = Date.now();
    if (this.joined && (this.own?.now() ?? 0) > SPEAKING) this.heard.set(this.joined.session, now);
    for (const [session, { connection }] of this.peers) {
      const level = connection.getReceivers()[0]?.getSynchronizationSources()[0]?.audioLevel ?? 0;
      if (level > SPEAKING) this.heard.set(session, now);
    }
    this.changed();
  };

  private person = ({ id, name, session, muted: theirs }: CallMember): CallPerson => {
    const muted = id === this.me && this.status !== "out" ? this.muted : theirs;
    const state = this.peers.get(session)?.connection.connectionState;
    return {
      id,
      name,
      muted,
      blocked: id !== this.me && this.blocked.has(id),
      speaking: !muted && (id === this.me || !this.blocked.has(id)) && Date.now() - (this.heard.get(session) ?? 0) < SPEAKING_FOR_MS,
      link: state === undefined || state === "connected" ? "ok" : state === "failed" ? "failed" : "connecting",
    };
  };

  /** Tells the screen, if anything it shows changed. */
  private changed(): void {
    const { status, muted, problem } = this;
    const next: CallView = { status, muted, problem, people: this.members.map(this.person) };
    if (JSON.stringify(next) === JSON.stringify(this.shown)) return;
    this.shown = next;
    this.listeners.forEach((listener) => listener());
  }
}

async function limitSending(connection: RTCPeerConnection): Promise<void> {
  const [sender] = connection.getSenders();
  const parameters = sender?.getParameters();
  if (!sender || !parameters?.encodings?.[0]) return;
  parameters.encodings[0].maxBitrate = BITS_PER_SECOND;
  await sender.setParameters(parameters).catch(() => {}); // Only a saving.
}

/** Whether this browser can take part: a microphone (needs https, or localhost) and WebRTC. */
export function canCall(): boolean {
  return typeof RTCPeerConnection !== "undefined" && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

function loudness(microphone: MediaStream): { now: () => number; stop: () => void } {
  if (typeof AudioContext === "undefined") return { now: () => 0, stop: () => {} };
  const audio = new AudioContext();
  const analyser = audio.createAnalyser();
  // At 48 kHz 170 ms: nearly all there is between two looks (LISTEN_EVERY_MS).
  analyser.fftSize = 8192;
  audio.createMediaStreamSource(microphone).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    now: () => {
      analyser.getFloatTimeDomainData(samples);
      return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    },
    stop: () => void audio.close(),
  };
}

export const liveCall = new LiveCall({
  join: (muted) => socket.emitWithAck("call:join", { muted }),
  leave: () => socket.connected && socket.emit("call:leave"),
  mute: (muted) => socket.connected && socket.emit("call:mute", { muted }),
  signal: (to, signal) => socket.connected && socket.emit("call:signal", { to, signal }),
  // Without these a player with speakers would send everyone their own voice back.
  microphone: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
  connection: (config) => new RTCPeerConnection(config),
  play: (voice) => {
    const element = new Audio();
    element.srcObject = voice;
    // The player has just pressed Join, so the browser allows it.
    element.play().catch((error: unknown) => (error as Error).name !== "AbortError" && console.warn("Couldn't play a voice:", error));
    return () => {
      element.pause();
      element.srcObject = null;
    };
  },
  loudness,
});
