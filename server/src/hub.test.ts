/** The hub and the page's connection together: what a plain WebSocket leaves to us (Socket.IO did it before 9.6). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLOSED_BY_SERVER, MAX_VOICE_BYTES, OLD_VERSION, encodeMessage, WELCOME } from "@game/shared";
import { Connection } from "../../client/src/connection.js";
import { Hub, type GameSocket, type Heartbeat } from "./hub.js";
import { TestServer, connect, dropLine, killLine } from "./testing/lines.js";

const opened: Connection[] = [];
const started: TestServer[] = [];
afterEach(() => {
  for (const connection of opened.splice(0)) connection.disconnect();
  for (const server of started.splice(0)) server.stop();
  vi.restoreAllMocks();
});

function serve(heartbeat?: Heartbeat, address?: string) {
  const hub = new Hub(heartbeat);
  const sockets: GameSocket[] = [];
  const lost: GameSocket[] = [];
  hub.onConnection((socket) => {
    sockets.push(socket);
    socket.onLost(() => lost.push(socket));
    socket.on("rooms:list", (reply) => reply({ ok: true, rooms: [] }));
    socket.on("room:watch", ({ code }) => socket.join(code));
  });
  const server = new TestServer(hub, address);
  started.push(server);
  return { hub, server, sockets, lost };
}

function page(address: string, ...options: [version?: string, options?: Parameters<typeof connect>[2]]): Connection {
  const connection = connect(address, ...options);
  opened.push(connection);
  return connection;
}

const until = (ready: () => boolean) => vi.waitFor(() => expect(ready()).toBe(true), { timeout: 2000, interval: 2 });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("a line that goes dead without a word", () => {
  const heartbeat = { pingEveryMs: 20, silentMs: 60 };

  it("is noticed by the server, which takes the player as gone", async () => {
    const { hub, server, lost, sockets } = serve(heartbeat);
    const ana = page(server.address);
    await until(() => ana.connected);
    expect(hub.size).toBe(1);
    killLine(ana);
    await until(() => lost.length === 1);
    expect(hub.size).toBe(0);
    expect(lost[0]).toBe(sockets[0]);
  });

  it("is noticed by the page, which connects again", async () => {
    const { server, sockets } = serve(heartbeat);
    const ana = page(server.address, "dev", { silentMs: 60 });
    await until(() => ana.connected);
    const gone = vi.fn();
    ana.on("disconnect", gone);
    killLine(ana);
    await until(() => gone.mock.calls.length === 1);
    await until(() => ana.connected && sockets.length === 2);
  });

  it("says how long a page took to answer, once for each question, whatever a page sends", async () => {
    const { hub, server, sockets } = serve({ pingEveryMs: 50, silentMs: 5000 });
    const took: number[] = [];
    hub.answered = (ms) => took.push(ms);
    const ana = page(server.address);
    await until(() => ana.connected);
    for (let i = 0; i < 20; i++) sockets[0]!.receive("pong");
    expect(took).toEqual([]);
    await until(() => took.length === 2);
    for (const ms of took) expect(ms).toBeLessThan(40);
    const asked = sockets[0]!.pingedAt;
    sockets[0]!.ping(asked - 300);
    sockets[0]!.receive("pong");
    sockets[0]!.receive("pong");
    expect(took).toHaveLength(3);
    expect(took[2]).toBeGreaterThanOrEqual(300);
  });

  it("isn't mistaken for a quiet one: the page answers the server's pings", async () => {
    const { server, lost } = serve(heartbeat);
    const ana = page(server.address, "dev", { silentMs: 60 });
    const gone = vi.fn();
    ana.on("disconnect", gone);
    await wait(250);
    expect(ana.connected).toBe(true);
    expect(lost).toEqual([]);
    expect(gone).not.toHaveBeenCalled();
  });
});

describe("connecting", () => {
  it("keeps trying until there is a server, then sends what was written meanwhile, in order", async () => {
    const early = page("test-later");
    const failed = vi.fn();
    early.on("connect_error", failed);
    const order: number[] = [];
    const answers = [1, 2, 3].map((n) => early.emitWithAck("rooms:list").then(() => order.push(n)));
    await until(() => failed.mock.calls.length >= 3);
    serve(undefined, "test-later");
    await Promise.all(answers);
    expect(order).toEqual([1, 2, 3]);
  });

  it("tries at once when asked, without waiting its turn", async () => {
    const late = page("test-asked", "dev", { retryMs: 60_000, longestRetryMs: 60_000 });
    await new Promise<void>((resolve) => late.once("connect_error", () => resolve()));
    serve(undefined, "test-asked");
    late.connect();
    await until(() => late.connected);
  });

  it("gives up a try the server never answers, and tries again", async () => {
    let tries = 0;
    const silent = new Connection({ retryMs: 1, giveUpMs: 20, open: () => (tries++, { send() {}, close() {}, addEventListener() {} }) });
    opened.push(silent);
    silent.connect();
    await until(() => tries >= 3);
  });

  it("stops trying when its version is old, and says so", async () => {
    const { hub, server, sockets } = serve();
    hub.admit((version) => version === "v2");
    const old = page(server.address, "v1");
    const problems: string[] = [];
    old.on("connect_error", (problem) => problems.push(problem.message));
    await until(() => problems.length === 1);
    await wait(150);
    expect(problems).toEqual([OLD_VERSION]);
    expect(old.connected).toBe(false);
    expect(sockets).toEqual([]);
    const current = page(server.address, "v2");
    await until(() => current.connected);
  });

  it("comes back by itself after a drop; an answer still awaited is refused, not left hanging", async () => {
    const { hub, server, sockets } = serve();
    hub.onConnection((socket) => sockets.push(socket)); // answers nothing
    const ana = page(server.address);
    await until(() => ana.connected);
    const answer = ana.emitWithAck("rooms:list");
    dropLine(ana);
    await expect(answer).rejects.toThrow("lost before the answer");
    await until(() => ana.connected && sockets.length === 2);
  });

  it("takes the device's word that the network is gone, and is back as soon as it returns", async () => {
    const { server, lost } = serve();
    const ana = page(server.address, "dev", { retryMs: 60_000, longestRetryMs: 60_000 });
    await until(() => ana.connected);
    const gone = vi.fn();
    ana.on("disconnect", gone);
    ana.networkLost();
    expect(ana.connected).toBe(false);
    expect(gone).toHaveBeenCalledOnce();
    await until(() => lost.length === 1);
    ana.connect();
    await until(() => ana.connected);
  });

  it("stays away once the page itself disconnects", async () => {
    const { server, sockets } = serve();
    const ana = page(server.address);
    await until(() => ana.connected);
    ana.disconnect();
    await wait(150);
    expect(ana.connected).toBe(false);
    expect(sockets).toHaveLength(1);
  });
});

describe("rooms", () => {
  it("a message to a room reaches everyone in it once, or all but one, and nobody who left", async () => {
    const { hub, server, sockets } = serve();
    const heard: string[] = [];
    const pages = ["a", "b", "c"].map((name) => {
      const each = page(server.address);
      each.on("room:closed", ({ message }) => heard.push(`${name}:${message}`));
      return each;
    });
    await until(() => sockets.length === 3);
    for (const socket of sockets) socket.join("R");
    hub.to("R").emit("room:closed", { code: "R", message: "all" });
    sockets[0]!.to("R").emit("room:closed", { code: "R", message: "others" });
    sockets[1]!.leave("R");
    hub.to("R").emit("room:closed", { code: "R", message: "left" });
    dropLine(pages[2]!);
    await until(() => hub.members("R").length === 1);
    hub.to("R").emit("room:closed", { code: "R", message: "one" });
    await until(() => heard.includes("a:one"));
    expect(heard.filter((h) => !h.startsWith("c")).sort()).toEqual(["a:all", "a:left", "a:one", "b:all", "b:others"]);
  });

  it("one broken line doesn't stop a message to the others", () => {
    const { hub } = serve();
    const got: string[] = [];
    const broken = hub.open({ send: () => { throw new Error("closed"); }, close: () => {} }, "dev");
    const fine = hub.open({ send: (text) => got.push(text), close: () => {} }, "dev");
    broken.join("R");
    fine.join("R");
    hub.to("R").emit("seat:replaced");
    expect(got).toEqual([WELCOME, '["seat:replaced",[]]']);
  });
});

describe("what arrives from anyone", () => {
  function raw() {
    const { hub, lost } = serve();
    const got: string[] = [];
    const closed: number[] = [];
    const socket = hub.open({ send: (text) => got.push(text), close: (code) => closed.push(code) }, null);
    return { hub, socket, got, closed, lost };
  }

  it("a frame that isn't a message goes to the screen to be counted, and no further, unread", () => {
    const { socket, got, closed } = raw();
    const seen: unknown[] = [];
    const parse = vi.spyOn(JSON, "parse");
    socket.screen({ unread: (event, length) => (seen.push([event, length]), null), read: () => (seen.push("read"), null) });
    // The last one is a message, but not as a page writes it: its name can't be known without reading it, nor then limited.
    for (const bad of ["{", "[]", '["x"]', '[1,{"ok":true}]', '["__proto__",[]]', '[ "rooms:list",[],1]']) socket.receive(bad);
    expect(seen).toEqual([["", 1], ["", 2], ["", 5], ["", 15], ["", 16], ["", 20]]);
    expect(parse).not.toHaveBeenCalled();
    expect(got).toEqual([WELCOME]);
    expect(closed).toEqual([]);
  });

  it("a frame that isn't text ends the connection, once", () => {
    const { socket, closed, lost } = raw();
    socket.receive(new ArrayBuffer(4));
    expect(closed).toEqual([1003]);
    expect(lost).toEqual([socket]);
    socket.ended(); // the line says so too
    expect(lost).toEqual([socket]);
  });

  it("a text far too long for its message is counted, but never read: reading takes memory all rooms share", () => {
    const { socket } = raw();
    const parse = vi.spyOn(JSON, "parse");
    const seen: string[] = [];
    socket.screen({ unread: (event, _length, tooLong) => (tooLong && seen.push(`${event} too long`), null), read: (event) => (seen.push(event), { answer: {}, end: false }) });
    const filler = "{},".repeat(700_000);
    const names = ["x", "game:move", "chat:voice", "room:restore", "made:up"];
    for (const event of names) socket.receive(`["${event}",[[${filler}{}]],1]`);
    expect(seen).toEqual(names.map((name) => `${name} too long`));
    expect(parse).not.toHaveBeenCalled();
    // The largest that are allowed do get read.
    socket.receive(encodeMessage("chat:voice", [{ audio: new Uint8Array(MAX_VOICE_BYTES), mime: "audio/webm;codecs=opus", ms: 30_000 }], 1));
    socket.receive(encodeMessage("room:restore", ["x".repeat(1_999_000)] as never, 2));
    expect(seen.slice(5)).toEqual(["chat:voice", "room:restore"]);
  });

  it("a message refused by its name is answered without being read, and one refused for what is in it is answered too", () => {
    const { socket, got, closed } = raw();
    const parse = vi.spyOn(JSON, "parse");
    const no = (why: string, end = false) => ({ answer: { ok: false, why }, end });
    socket.screen({ unread: (event) => (event === "chat:send" ? no("fast") : null), read: (_event, args) => (args.length > 1 ? no("contents", true) : null) });
    socket.receive('["chat:send",[{"text":"hi"}],7]');
    socket.receive('["chat:send",[[1,5]]]'); // wants no answer
    expect(parse).not.toHaveBeenCalled();
    expect(got.slice(1)).toEqual(['[7,{"ok":false,"why":"fast"}]']);
    socket.receive('["rooms:list",[1,2],8]');
    expect(got.slice(2)).toEqual(['[8,{"ok":false,"why":"contents"}]']);
    expect(closed).toEqual([CLOSED_BY_SERVER]);
  });

  it("a handler that fails is reported, and the connection goes on", () => {
    const { hub, socket, got } = raw();
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = vi.spyOn(hub, "failed");
    socket.receive('["room:watch",[]]'); // the handler above expects a code
    expect(report).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledOnce();
    socket.receive('["rooms:list",[],1]');
    expect(got.at(-1)).toBe('[1,{"ok":true,"rooms":[]}]');
  });

  it("nothing is handled after the server ended the connection", () => {
    const { socket, got, closed } = raw();
    socket.disconnect();
    socket.receive('["rooms:list",[],1]');
    expect(closed).toEqual([CLOSED_BY_SERVER]);
    expect(got).toEqual([WELCOME]);
  });
});
