/**
 * The page's live connection to the game server, over the browser's WebSocket
 * (wire.ts says how messages travel). It connects by itself and keeps trying,
 * waiting a little longer each time; a message sent meanwhile goes out once it
 * is connected. An answer still awaited when the connection drops never comes,
 * so its promise is rejected.
 */
import {
  CLOSED_OLD_VERSION,
  OLD_VERSION,
  PING,
  PONG,
  SILENT_MS,
  WELCOME,
  decodeFrame,
  encodeMessage,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from "@game/shared";
import type { OwnRequests } from "../../server/src/playerApi.js";

/** What the connection itself says, beside the server's messages. */
interface OwnEvents {
  /** Connected: the server listens. */
  connect: () => void;
  /** The connection was lost. */
  disconnect: () => void;
  /** The server answered after the page asked whether it was still there (`wake`): what it sent before is here. */
  awake: () => void;
  /** A try failed; `OLD_VERSION` as its message: the page must reload, and the tries stop. */
  connect_error: (problem: Error) => void;
}

type Events = ServerToClientEvents & OwnEvents;
type Requests = ClientToServerEvents & OwnRequests;

/** The answer a message gets: what its reply function is given. */
type Answer<E extends keyof Requests> = Parameters<Requests[E]> extends [...unknown[], (reply: infer R) => void] ? R : never;
/** A message's arguments without the reply function. */
type Asked<E extends keyof Requests> = Parameters<Requests[E]> extends [...infer A, (reply: never) => void] ? A : never;

/** The part of a WebSocket used here (tests pass their own). */
export interface SocketLike {
  send(text: string): void;
  close(): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  addEventListener(type: "close", listener: (event: { code: number }) => void): void;
}

export interface ConnectionOptions {
  /** Opens a socket to the server. */
  open: () => SocketLike;
  /** The wait before the second try; it doubles up to the longest. */
  retryMs?: number;
  longestRetryMs?: number;
  /** A try with no welcome for this long is given up. */
  giveUpMs?: number;
  /** A connection with no sign of the server for this long is lost. */
  silentMs?: number;
  /** After the page comes back, the wait for the server's answer to a question before the connection is given up. */
  probeMs?: number;
}

export class Connection {
  connected = false;
  private socket: SocketLike | null = null;
  private readonly listeners = new Map<string, Set<(...args: never[]) => void>>();
  /** Messages written while not connected. */
  private waiting: string[] = [];
  /** Who waits for an answer, by the message's number; `sent`: the server may have it. */
  private readonly answers = new Map<number, { resolve: (reply: never) => void; reject: (problem: Error) => void; sent: boolean }>();
  private lastId = 0;
  private tries = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private watch: ReturnType<typeof setInterval> | undefined;
  private probing: ReturnType<typeof setTimeout> | undefined;
  /** A question to the server (`wake`) is waiting for its answer. */
  private asking = false;
  /** When anything last came from the server (by the clock, as a hidden page's timers run late). */
  private heardAt = 0;
  /** How many things have come from the server. */
  private heard = 0;
  /** When the socket now trying or open was made. */
  private openedAt = 0;
  private readonly options: Required<ConnectionOptions>;

  constructor(options: ConnectionOptions) {
    this.options = { retryMs: 1000, longestRetryMs: 5000, giveUpMs: 20_000, silentMs: SILENT_MS, probeMs: 3000, ...options };
  }

  on<E extends keyof Events>(event: E, listener: Events[E]): void {
    const listeners = this.listeners.get(event) ?? new Set();
    this.listeners.set(event, listeners.add(listener));
  }

  off<E extends keyof Events>(event: E, listener: Events[E]): void {
    this.listeners.get(event)?.delete(listener);
  }

  once<E extends keyof Events>(event: E, listener: Events[E]): void {
    const only = ((...args: never[]) => {
      this.off(event, only);
      (listener as (...args: never[]) => void)(...args);
    }) as Events[E];
    this.on(event, only);
  }

  /** Sends a message; a reply function as the last argument gets the answer, if it comes. */
  emit<E extends keyof Requests>(event: E, ...args: Parameters<Requests[E]>): void {
    const reply = (args as unknown[]).at(-1);
    if (typeof reply !== "function") return this.write(encodeMessage(event, args));
    this.ask(event, args.slice(0, -1), reply as (reply: never) => void, () => {});
  }

  /** Sends a message and waits for its answer. */
  emitWithAck<E extends keyof Requests>(event: E, ...args: Asked<E>): Promise<Answer<E>> {
    return new Promise((resolve, reject) => this.ask(event, args, resolve as (reply: never) => void, reject));
  }

  /** Connects now, without waiting for the next try. */
  connect(): void {
    if (this.connected) return;
    this.tries = 0;
    this.open();
  }

  /**
   * The page is shown again, or the network is back (a phone woken, an app switched back to): get the
   * connection working now instead of when the silence is noticed, up to a minute later. With no socket
   * or one still trying it tries at once; a connection that looks fine is asked a question, and given up
   * (so that the next try comes at once) if the server doesn't answer within `probeMs`. Only its answer
   * counts: a dead connection may still hand over what came before the phone slept. While things keep
   * coming (a slow line, with much to catch up on) the answer behind them is waited for.
   */
  wake(): void {
    if (!this.connected) {
      // The page says it is back in several ways at once (visibility, pageshow, online): one try is enough for a moment.
      if (this.socket && Date.now() - this.openedAt < 1000) return;
      return this.connect();
    }
    if (this.probing !== undefined) return;
    this.emit("ping");
    this.asking = true;
    const wait = () => {
      const heard = this.heard;
      this.probing = setTimeout(() => {
        this.probing = undefined;
        if (this.heard !== heard) wait();
        else this.over("The server didn't answer after the page came back", true);
      }, this.options.probeMs);
    };
    wait();
  }

  /** The device lost its network: the socket may not say so for a long time. */
  networkLost(): void {
    if (this.socket) this.over("The network was lost");
  }

  /** Ends the connection for good (until `connect`). */
  disconnect(): void {
    this.stop();
    this.drop();
  }

  private ask(event: string, args: readonly unknown[], resolve: (reply: never) => void, reject: (problem: Error) => void): void {
    const id = ++this.lastId;
    this.answers.set(id, { resolve, reject, sent: this.connected });
    this.write(encodeMessage(event, args, id));
  }

  private write(text: string): void {
    if (this.connected) this.socket!.send(text);
    else this.waiting.push(text);
  }

  private say<E extends keyof Events>(event: E | (string & {}), ...args: unknown[]): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) (listener as (...args: unknown[]) => void)(...args);
  }

  /** Forgets the socket and the timers; what arrives from it later is not ours. */
  private stop(): void {
    clearTimeout(this.retry);
    clearInterval(this.watch);
    clearTimeout(this.probing);
    this.probing = undefined;
    this.asking = false;
    const old = this.socket;
    this.socket = null;
    old?.close();
  }

  private open(): void {
    this.stop();
    const socket = this.options.open();
    this.socket = socket;
    this.heardAt = Date.now();
    this.openedAt = Date.now();
    // By the clock, as a hidden page's timers run late: a page back from sleep finds the silence at once.
    const { giveUpMs, silentMs } = this.options;
    this.watch = setInterval(() => {
      if (Date.now() - this.heardAt >= (this.connected ? silentMs : giveUpMs)) this.over("The server didn't answer");
    }, Math.min(giveUpMs, silentMs) / 5);
    socket.addEventListener("message", ({ data }) => {
      if (this.socket !== socket) return;
      this.heardAt = Date.now();
      this.heard++;
      if (data === PING) socket.send(PONG);
      else if (data === WELCOME) this.welcomed();
      else if (typeof data === "string") this.read(data);
    });
    socket.addEventListener("close", ({ code }) => {
      if (this.socket !== socket) return;
      if (code === CLOSED_OLD_VERSION) {
        this.stop();
        this.say("connect_error", new Error(OLD_VERSION));
      } else this.over("The connection was closed");
    });
  }

  /** The server has answered the question of `wake`: it is there, and has said what it had to say. */
  private answered(): void {
    if (!this.asking || !this.connected) return;
    this.asking = false;
    clearTimeout(this.probing);
    this.probing = undefined;
    this.say("awake");
  }

  private welcomed(): void {
    this.connected = true;
    this.tries = 0;
    const waiting = this.waiting;
    this.waiting = [];
    for (const text of waiting) this.socket!.send(text);
    for (const answer of this.answers.values()) answer.sent = true;
    this.say("connect");
  }

  private read(text: string): void {
    const frame = decodeFrame(text);
    if (!frame) return console.error("The server sent something that isn't a message");
    if ("event" in frame) {
      this.say(frame.event, ...frame.args);
      // The server's answer to the page's question: everything it sent before it has been taken in.
      if (frame.event === "pong") this.answered();
      return;
    }
    this.answers.get(frame.answerTo)?.resolve(frame.reply as never);
    this.answers.delete(frame.answerTo);
  }

  /** The socket ended, or a try failed: try again in a while. */
  private over(why: string, again = false): void {
    this.stop();
    const { retryMs, longestRetryMs } = this.options;
    // Not all pages at the same moment, after a restart; at once when the page has just come back.
    if (again) this.tries = 0;
    const wait = again ? 0 : Math.min(longestRetryMs, retryMs * 2 ** this.tries++) * (0.5 + Math.random());
    this.retry = setTimeout(() => this.open(), wait);
    if (this.connected) this.drop();
    else this.say("connect_error", new Error(why));
  }

  private drop(): void {
    if (!this.connected) return;
    this.connected = false;
    for (const [id, answer] of this.answers) {
      if (!answer.sent) continue;
      this.answers.delete(id);
      answer.reject(new Error("The connection was lost before the answer came"));
    }
    this.say("disconnect");
  }
}
