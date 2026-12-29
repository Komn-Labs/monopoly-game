import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PING, WELCOME, decodeFrame, encodeMessage } from "@game/shared";
import { Connection, type SocketLike } from "./connection.js";

/** A server's end in memory: what the page sent, and a way to say things to it. */
class FakeSocket implements SocketLike {
  sent: string[] = [];
  closed = false;
  private onMessage: Array<(event: { data: unknown }) => void> = [];
  private onClose: Array<(event: { code: number }) => void> = [];
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.closed = true;
  }
  addEventListener(type: "message" | "close", listener: never) {
    (type === "message" ? this.onMessage : this.onClose).push(listener);
  }
  say(data: unknown) {
    this.onMessage.forEach((listener) => listener({ data }));
  }
  /** What the page sent that asks the server something: its event names. */
  asked = () => this.sent.map((text) => decodeFrame(text)).flatMap((frame) => (frame && "event" in frame ? [frame.event] : []));
}

describe("Connection.wake: the page is shown again", () => {
  let sockets: FakeSocket[];
  let connection: Connection;
  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    connection = new Connection({ open: () => (sockets.push(new FakeSocket()), sockets.at(-1)!), probeMs: 3000, silentMs: 45_000, giveUpMs: 20_000 });
  });
  afterEach(() => {
    connection.disconnect();
    vi.useRealTimers();
  });

  const connected = () => {
    connection.connect();
    sockets.at(-1)!.say(WELCOME);
  };

  it("with no connection at all, tries at once", () => {
    connection.wake();
    expect(sockets).toHaveLength(1);
  });

  it("while a try is going on, starts a fresh one instead of waiting for the next", () => {
    connection.connect();
    vi.advanceTimersByTime(1000);
    connection.wake();
    expect(sockets).toHaveLength(2);
  });

  it("visibility, pageshow and online come together: one new try is enough for a moment", () => {
    connection.connect();
    connection.wake();
    connection.wake();
    connection.wake();
    expect(sockets).toHaveLength(1);
  });

  it("says 'awake' when the server answers, after what it sent first", () => {
    connected();
    const order: string[] = [];
    connection.on("awake", () => order.push("awake"));
    connection.on("room:updated" as never, (() => order.push("room")) as never);
    connection.wake();
    sockets[0]!.say(encodeMessage("room:updated" as never, [{}] as never));
    sockets[0]!.say(encodeMessage("pong", [Date.now()]));
    expect(order).toEqual(["room", "awake"]);
    // Only once, and not for a server that was never asked.
    sockets[0]!.say(encodeMessage("pong", [Date.now()]));
    expect(order).toEqual(["room", "awake"]);
  });

  it("a connection that answers is kept", () => {
    connected();
    connection.wake();
    expect(sockets[0]!.asked()).toEqual(["ping"]);
    sockets[0]!.say(encodeMessage("pong", [Date.now()]));
    vi.advanceTimersByTime(10_000);
    expect(connection.connected).toBe(true);
    expect(sockets).toHaveLength(1);
  });

  it("a connection that doesn't answer in a few seconds is dropped and made again at once", () => {
    connected();
    const lost = vi.fn();
    connection.on("disconnect", lost);
    connection.wake();
    vi.advanceTimersByTime(2999);
    expect(connection.connected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(connection.connected).toBe(false);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
  });

  it("asks once however often the page says it is back (visibility, pageshow and online come together)", () => {
    connected();
    connection.wake();
    connection.wake();
    connection.wake();
    expect(sockets[0]!.asked()).toEqual(["ping"]);
  });

  it("what a dead connection still hands over isn't an answer: not the server's own ping, nor an old message", () => {
    connected();
    const awake = vi.fn();
    connection.on("awake", awake);
    connection.wake();
    // Both came before the phone slept, and are read only now.
    sockets[0]!.say(PING);
    sockets[0]!.say(encodeMessage("room:updated" as never, [{}] as never));
    vi.advanceTimersByTime(6001);
    expect(awake).not.toHaveBeenCalled();
    expect(sockets).toHaveLength(2);
  });

  it("a slow line with much to catch up on isn't given up while things come", () => {
    connected();
    connection.wake();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(2500);
      sockets[0]!.say(encodeMessage("room:updated" as never, [{}] as never));
    }
    sockets[0]!.say(encodeMessage("pong", [Date.now()]));
    vi.advanceTimersByTime(10_000);
    expect(connection.connected).toBe(true);
    expect(sockets).toHaveLength(1);
  });
});
