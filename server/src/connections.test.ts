/**
 * The server with real sockets: browsers create and join a room, the host
 * starts the game, and every browser runs it from the moves the server passes
 * on (SPEC.md Part 2, C). The main check: all browsers have the same game
 * after every move, and a move the rules refuse changes nothing anywhere.
 */
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import {
  actionRejection,
  applyMove,
  nextFloat,
  seedRng,
  startOnlineGame,
  type ClientToServerEvents,
  type GameState,
  type Move,
  type Room,
  type ServerToClientEvents,
} from "@game/shared";
import { randomStep } from "../../shared/src/testing/gameCheck.js";
import { handleConnections, type GameServer } from "./connections.js";
import { MAX_WRONG_GUESSES, RoomStore } from "./rooms.js";

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** One player's browser: its socket, its seat, and the game it runs itself. */
interface Browser {
  socket: ClientSocket;
  seatId: string;
  room?: Room;
  state?: GameState;
  /** Every move received, in the order it arrived. */
  moves: Move[];
  /** Moves the rules refused here. */
  refused: number[];
}

let httpServer: HttpServer;
let io: GameServer;
let url: string;
const sockets: ClientSocket[] = [];

beforeEach(async () => {
  httpServer = createServer();
  io = new Server(httpServer);
  handleConnections(io, new RoomStore());
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  await io.close();
});

async function openBrowser(): Promise<Browser> {
  const socket: ClientSocket = connect(url, { transports: ["websocket"], forceNew: true });
  sockets.push(socket);
  const browser: Browser = { socket, seatId: "", moves: [], refused: [] };
  socket.on("room:updated", (room) => {
    browser.room = room;
  });
  socket.on("game:started", (start) => {
    browser.state = startOnlineGame(start);
  });
  // What every browser does with a move: apply it with the engine, in order.
  socket.on("game:move", (move) => {
    browser.moves.push(move);
    const result = applyMove(browser.state!, move);
    if (result.ok) browser.state = result.state;
    else browser.refused.push(move.seq);
  });
  await new Promise<void>((resolve) => socket.once("connect", resolve));
  return browser;
}

/** Waits until `ready` is true, checking every few milliseconds. */
async function until(ready: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** Opens a private room with the first name and seats the others in it. */
async function room(...names: string[]): Promise<Browser[]> {
  const browsers = await Promise.all(names.map(openBrowser));
  const [host, ...guests] = browsers;
  const created = await host!.socket.emitWithAck("room:create", {
    name: names[0]!,
    maxPlayers: Math.max(2, names.length),
    visibility: "private",
  });
  if (!created.ok) throw new Error(created.error.message);
  host!.seatId = created.seatId;
  host!.room = created.room;
  for (const [i, guest] of guests.entries()) {
    const joined = await guest.socket.emitWithAck("room:join", { code: created.room.code.toLowerCase(), name: names[i + 1]! });
    if (!joined.ok) throw new Error(joined.error.message);
    guest.seatId = joined.seatId;
    guest.room = joined.room;
  }
  return browsers;
}

async function startGame(browsers: Browser[]): Promise<void> {
  const reply = await browsers[0]!.socket.emitWithAck("game:start", { settings: {} });
  if (!reply.ok) throw new Error(reply.error.message);
  await until(() => browsers.every((b) => b.state), "the game to start everywhere");
}

/** Sends a move from this browser and waits until every browser has received it. */
async function send(from: Browser, everyone: Browser[], action: unknown): Promise<number> {
  const reply = await from.socket.emitWithAck("game:move", { action } as never);
  if (!reply.ok) throw new Error(reply.error.message);
  await until(() => everyone.every((b) => (b.moves.at(-1)?.seq ?? 0) >= reply.seq), `move ${reply.seq} to reach everyone`);
  return reply.seq;
}

const json = (state: GameState | undefined) => JSON.stringify(state);

describe("rooms over sockets", () => {
  it("tells the others when someone joins or leaves, and gives the new player the room", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    await until(() => ana!.room?.seats.length === 2, "Ana to hear that Ben joined");
    expect(ben!.room!.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);

    expect(await ben!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await until(() => ana!.room?.seats.length === 1, "Ana to hear that Ben left");
  });

  it("frees the seat of a browser that disconnects", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    ben!.socket.disconnect();
    await until(() => ana!.room?.seats.length === 1, "Ben's seat to be freed");
    expect(ana!.room!.seats.map((s) => s.name)).toEqual(["Ana"]);
  });

  it("answers refusals with a code and a message for the player", async () => {
    const [ana] = await room("Ana");
    const browser = await openBrowser();

    expect(await browser.socket.emitWithAck("room:join", { code: "ZZZZ", name: "Ben" })).toMatchObject({
      ok: false,
      error: { code: "not-found" },
    });
    expect(await ana!.socket.emitWithAck("room:join", { code: ana!.room!.code, name: "Ana 2" })).toMatchObject({
      ok: false,
      error: { code: "already-in-room" },
    });
    expect(await browser.socket.emitWithAck("game:move", { action: { type: "roll" } })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
    expect(await browser.socket.emitWithAck("room:join", { code: 7 } as never)).toMatchObject({
      ok: false,
      error: { code: "bad-message", message: expect.any(String) },
    });
  });

  it("survives a request without a reply callback", async () => {
    const browser = await openBrowser();
    (browser.socket.emit as (event: string, request: unknown) => void)("room:create", { name: "Ana", maxPlayers: 2, visibility: "public" });
    (browser.socket.emit as (event: string) => void)("rooms:list");
    const pong = new Promise<number>((resolve) => browser.socket.once("pong", resolve));
    browser.socket.emit("ping");
    expect(await pong).toBeGreaterThan(0);
  });
});

describe("room kinds and the room list over sockets", () => {
  it("lists public rooms only, and needs a room kind to create one", async () => {
    const [ana] = await room("Ana", "Ben");
    const cy = await openBrowser();
    expect(await cy.socket.emitWithAck("room:create", { name: "Cy", maxPlayers: 3, visibility: "open" } as never)).toMatchObject({
      ok: false,
      error: { code: "bad-message" },
    });
    const created = await cy.socket.emitWithAck("room:create", { name: "Cy", maxPlayers: 3, visibility: "public" });
    if (!created.ok) throw new Error(created.error.message);

    expect(ana!.room!.code).toMatch(/^[A-Z]{6}$/);
    expect(created.room.code).toMatch(/^[A-Z]{4}$/);
    const listed = await (await openBrowser()).socket.emitWithAck("rooms:list");
    expect(listed).toEqual({ ok: true, rooms: [{ code: created.room.code, host: "Cy", players: 1, maxPlayers: 3, started: false }] });
  });

  it(`stops a connection guessing codes after ${MAX_WRONG_GUESSES} wrong ones`, async () => {
    const [ana] = await room("Ana", "Ben");
    const guesser = await openBrowser();
    for (let i = 0; i < MAX_WRONG_GUESSES; i++) {
      const reply = await guesser.socket.emitWithAck(i % 2 ? "room:watch" : "room:join", { code: "ZZZZZZ", name: "Eve" });
      expect(reply).toMatchObject({ ok: false, error: { code: "not-found" } });
    }
    expect(await guesser.socket.emitWithAck("room:watch", { code: ana!.room!.code })).toMatchObject({
      ok: false,
      error: { code: "too-many-guesses" },
    });
    // Another connection is not held back.
    expect((await (await openBrowser()).socket.emitWithAck("room:watch", { code: ana!.room!.code })).ok).toBe(true);
  });
});

describe("watching over sockets", () => {
  it("a watcher gets the game so far and every move after, the same game as the players, and can't move", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await send(ana!, browsers, { type: "roll" });

    const watcher = await openBrowser();
    const watched = await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code.toLowerCase() });
    if (!watched.ok) throw new Error(watched.error.message);
    expect(watched.room.seats).toHaveLength(2);
    // The watcher catches up as a rejoining player will (6.5): start, then each move in order.
    let state = startOnlineGame(watched.game!.start);
    for (const move of watched.game!.moves) {
      const result = applyMove(state, move);
      if (result.ok) state = result.state;
    }
    watcher.state = state;
    expect(json(watcher.state)).toEqual(json(ana!.state));

    // Its own move is refused, and nobody gets it.
    expect(await watcher.socket.emitWithAck("game:move", { action: { type: "endTurn" } })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
    const everyone = [...browsers, watcher];
    const player = ana!.state!.players[ana!.state!.currentPlayerIndex]!.id === ana!.seatId ? ana! : ben!;
    const step = randomStep(player.state!, () => 0.5, true)!;
    const seq = await send(browsers.find((b) => b.seatId === step.playerId)!, everyone, step.action);
    expect(watcher.moves.map((m) => m.seq)).toEqual([seq]);
    expect(json(watcher.state)).toEqual(json(ana!.state));
    expect(ana!.room!.seats).toHaveLength(2);
  });

  it("can watch a private room that hasn't started, then sees it start; nobody can join after that, but anyone can watch", async () => {
    const browsers = await room("Ana", "Ben");
    const watcher = await openBrowser();
    const watched = await watcher.socket.emitWithAck("room:watch", { code: browsers[0]!.room!.code });
    expect(watched).toMatchObject({ ok: true, game: null });
    // A watcher must stop watching before taking a seat.
    expect(await watcher.socket.emitWithAck("room:join", { code: browsers[0]!.room!.code, name: "Cy" })).toMatchObject({
      ok: false,
      error: { code: "already-in-room" },
    });

    await startGame([...browsers, watcher]);
    expect(json(watcher.state)).toEqual(json(browsers[0]!.state));
    const late = await openBrowser();
    expect(await late.socket.emitWithAck("room:join", { code: browsers[0]!.room!.code, name: "Cy" })).toMatchObject({
      ok: false,
      error: { code: "game-started" },
    });
    expect((await late.socket.emitWithAck("room:watch", { code: browsers[0]!.room!.code })).ok).toBe(true);
  });

  it("a watcher can stop watching, and hears when the room closes", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    const code = ana!.room!.code;
    const [stays, goes] = [await openBrowser(), await openBrowser()];
    const closed: string[] = [];
    stays.socket.on("room:closed", (c) => closed.push(c));
    goes.socket.on("room:closed", (c) => closed.push(`goes ${c}`));
    for (const watcher of [stays, goes]) expect((await watcher.socket.emitWithAck("room:watch", { code })).ok).toBe(true);

    expect(await goes.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    expect(await goes.socket.emitWithAck("room:leave")).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    await ana!.socket.emitWithAck("room:leave");
    await ben!.socket.emitWithAck("room:leave");
    await until(() => closed.length > 0, "the watcher to hear the room closed");
    expect(closed).toEqual([code]);
    // No longer watching: it may now create a room of its own.
    expect((await stays.socket.emitWithAck("room:create", { name: "Cy", maxPlayers: 2, visibility: "public" })).ok).toBe(true);
  });
});

describe("a game over sockets", () => {
  it("starts the same game in every browser, and nobody can join after that", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben] = browsers;
    expect(await ben!.socket.emitWithAck("game:start", { settings: {} })).toMatchObject({ ok: false, error: { code: "not-host" } });

    await startGame(browsers);

    expect(browsers.map((b) => json(b.state))).toEqual(Array(3).fill(json(ana!.state)));
    expect(ana!.state!.players.map((p) => p.id)).toEqual(browsers.map((b) => b.seatId));
    await until(() => browsers.every((b) => b.room?.started), "everyone to see the game started");
    const late = await openBrowser();
    expect(await late.socket.emitWithAck("room:join", { code: ana!.room!.code, name: "Dee" })).toMatchObject({
      ok: false,
      error: { code: "game-started" },
    });
  });

  it("takes the sender from the connection, never from the message", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const [ana, ben] = browsers;

    // Ben pretends to be Ana, whose turn it is.
    await send(ben!, browsers, { type: "roll" });
    const pretended = await ben!.socket.emitWithAck("game:move", { action: { type: "roll" }, playerId: ana!.seatId } as never);

    expect(pretended.ok).toBe(true);
    await until(() => browsers.every((b) => b.moves.length === 2), "both moves");
    expect(ana!.moves.every((m) => m.playerId === ben!.seatId)).toBe(true);
    // Not Ben's turn: every browser refuses both, and the game hasn't moved.
    expect(browsers.map((b) => b.refused)).toEqual([
      [1, 2],
      [1, 2],
    ]);
    expect(ana!.state!.turn.lastRoll).toBeNull();
  });

  it("refuses an action that isn't a move in this game, and sends it to nobody", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const reply = await browsers[0]!.socket.emitWithAck("game:move", { action: { type: "cheat" } } as never);

    expect(reply).toMatchObject({ ok: false, error: { code: "bad-message" } });
    await send(browsers[0]!, browsers, { type: "roll" });
    expect(browsers[1]!.moves.map((m) => m.seq)).toEqual([1]);
  });

  it("tells the others which trade offer a player has open, and nothing else", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    const heard = new Map<Browser, unknown[]>(browsers.map((b) => [b, []]));
    for (const b of browsers) b.socket.on("offer:looking", (look) => heard.get(b)!.push(look));

    // Before the game starts there are no offers to look at.
    ben!.socket.emit("offer:looking", { offerId: 1 });
    await startGame(browsers);
    ben!.socket.emit("offer:looking", { offerId: 1 });
    ben!.socket.emit("offer:looking", { offerId: "1" } as never);
    ben!.socket.emit("offer:looking", { offerId: null });
    await until(() => heard.get(ana!)!.length === 2 && heard.get(cy!)!.length === 2, "both looks to arrive");
    // A round trip, so anything else Ben sent would have arrived by now.
    await send(ana!, browsers, { type: "roll" });

    const looks = [
      { playerId: ben!.seatId, offerId: 1 },
      { playerId: ben!.seatId, offerId: null },
    ];
    expect(heard.get(ana!)).toEqual(looks);
    expect(heard.get(cy!)).toEqual(looks);
    expect(heard.get(ben!)).toEqual([]);
  });

  it("plays hundreds of random moves with every browser showing the same game after each", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    await startGame(browsers);
    const bySeat = new Map(browsers.map((b) => [b.seatId, b]));
    let rng = seedRng("sockets");
    const random = () => {
      const [value, next] = nextFloat(rng);
      rng = next;
      return value;
    };

    let wrong = 0;
    for (let i = 0; i < 400; i++) {
      const state = browsers[0]!.state!;
      if (state.status === "finished") break;
      const before = json(state);

      if (i % 25 === 0) {
        // Now and then someone acts out of turn: every browser refuses it, nothing changes.
        const idle = browsers.find((b) => b.seatId !== state.players[state.currentPlayerIndex]!.id)!;
        const seq = await send(idle, browsers, { type: "roll" });
        if (state.turn.stage.type !== "auction") {
          wrong++;
          expect(browsers.every((b) => b.refused.includes(seq))).toBe(true);
          expect(browsers.map((b) => json(b.state))).toEqual(Array(3).fill(before));
        }
        continue;
      }

      const step = randomStep(state, random, true);
      if (!step) break;
      // The random players sometimes try what the rules refuse (an offer to themselves): so must every browser.
      const refusal = actionRejection(state, step.playerId, step.action);
      const seq = await send(bySeat.get(step.playerId)!, browsers, step.action);
      expect(browsers.map((b) => b.refused.includes(seq)), `move ${seq}: ${refusal?.reason}`).toEqual(Array(3).fill(refusal !== null));
      const after = json(browsers[0]!.state);
      if (refusal) expect(after).toEqual(before);
      expect(browsers.map((b) => json(b.state)), `after move ${seq}`).toEqual(Array(3).fill(after));
    }

    // Every browser received the same moves, numbered 1, 2, 3, … with no gaps.
    const seqs = browsers[0]!.moves.map((m) => m.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
    for (const b of browsers) expect(b.moves).toEqual(browsers[0]!.moves);
    expect(seqs.length).toBeGreaterThan(300);
    expect(wrong).toBeGreaterThan(5);
    // The moves exercised dice: the random values reached the engine.
    expect(browsers[0]!.state!.turn.number).toBeGreaterThan(20);
  }, 30_000);
});
