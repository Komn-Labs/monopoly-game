/**
 * The server with the page's own connections (testing/lines.ts): browsers create and join a room, the host
 * starts the game, and every browser runs it from the moves the server passes
 * on (SPEC.md Part 2, C). The main check: all browsers have the same game
 * after every move, and a move the rules refuse reaches nobody.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  MOVE_RANDOM_LIMIT,
  CHAT_HISTORY,
  MAX_CHAT_LENGTH,
  MAX_VOICE_BYTES,
  PLAYER_COLORS,
  REPORT_REASONS,
  VOICE_HISTORY,
  SERVER_ID,
  DEV_VERSION,
  OLD_VERSION,
  actionRejection,
  applyMove,
  encodeMessage,
  eventIn,
  availableActions,
  nextFloat,
  seedRng,
  startOnlineGame,
  type CallMember,
  type CallSignal,
  type ChatMessage,
  type GameState,
  type ClockView,
  type GameSoFar,
  type GameStart,
  type Move,
  type Rejoined,
  type Room,
  type RoomBackup,
} from "@game/shared";
import { randomStep } from "../../shared/src/testing/gameCheck.js";
import { LONG_TEXT, MAX_ROOMS_AN_ADDRESS, REPORTS, WRONG_CODES } from "./addresses.js";
import type { ClockTimes } from "./clock.js";
import { Countries } from "./countries.js";
import { handleConnections, type ConnectionOptions } from "./connections.js";
import type { Report } from "./reports.js";
import { MAX_WRONG_GUESSES, RoomStore, type RoomStoreOptions } from "./rooms.js";
import { GameSocket, Hub, type Heartbeat } from "./hub.js";
import { ABUSE_REFUSALS } from "./limits.js";
import { SavedRooms } from "./saving.js";
import { Signer } from "./signing.js";
import { TestServer, connect, dropLine, killLine } from "./testing/lines.js";
import { MemoryStorage } from "./testing/storage.js";
import type { Connection as ClientSocket } from "../../client/src/connection.js";

/** One player's browser: its socket, its seat, and the game it runs itself. */
interface Browser {
  socket: ClientSocket;
  seatId: string;
  token: string;
  room?: Room;
  start?: GameStart;
  state?: GameState;
  /** Every move received, in the order it arrived. */
  moves: Move[];
  /** Moves the server sent that the rules refused here: always none, as it refuses them first. */
  refused: number[];
  /** The game just before each move arrived, by the move's number. */
  before: Map<number, GameState>;
  /** The chat as this browser has it: the history it was given, then each message. */
  chat: ChatMessage[];
}

let server: TestServer;
let store: RoomStore;
let url: string;
const sockets: ClientSocket[] = [];

/** Short waits, so the tests don't take 30 seconds. */
const GRACE_MS = 150;
const EMPTY_MS = 250;
/** Auctions close quickly; nobody is removed for being slow unless a test asks. */
const AUCTION_CLOSE_MS = 120;

/** Starts a server with a new, empty room store: at a new address, or at `address` (a restart). */
async function startServer(address?: string, options: ConnectionOptions = {}, storeOptions: RoomStoreOptions = {}, heartbeat?: Heartbeat): Promise<void> {
  const hub = new Hub(heartbeat);
  store = new RoomStore(storeOptions);
  handleConnections(hub, store, {
    // Most tests send fast; the rate limits have tests of their own.
    rateLimits: false,
    seatGraceMs: GRACE_MS,
    emptyRoomMs: EMPTY_MS,
    botFill: false,
    clockTimes: { auctionMs: AUCTION_CLOSE_MS },
    ...options,
  });
  server = new TestServer(hub, address);
  url = server.address;
}

beforeEach(() => startServer());

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  server.stop();
});

async function openBrowser(version?: string, address?: string, country?: string): Promise<Browser> {
  const socket: ClientSocket = connect(url, version, {}, { address, country });
  sockets.push(socket);
  const browser: Browser = { socket, seatId: "", token: "", moves: [], refused: [], before: new Map(), chat: [] };
  socket.on("chat:history", (messages) => {
    browser.chat = messages;
  });
  socket.on("chat:message", (message) => {
    browser.chat.push(message);
  });
  socket.on("room:updated", (room) => {
    browser.room = room;
  });
  socket.on("game:started", (start) => {
    browser.start = start;
    browser.state = startOnlineGame(start);
  });
  // What every browser does with a move: apply it with the engine, in order.
  socket.on("game:move", (move) => {
    browser.moves.push(move);
    browser.before.set(move.seq, browser.state!);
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

/** Sends a move the rules must allow. */
async function send(from: Browser, everyone: Browser[], action: unknown): Promise<number> {
  const seq = await trySend(from, everyone, action);
  if (seq === null) throw new Error(`The rules refused ${JSON.stringify(action)}`);
  return seq;
}

/** Opens a private room with the first name and seats the others in it. */
async function room(...names: string[]): Promise<Browser[]> {
  const browsers = await Promise.all(names.map(() => openBrowser()));
  const [host, ...guests] = browsers;
  const created = await host!.socket.emitWithAck("room:create", {
    name: names[0]!,
    maxPlayers: Math.max(2, names.length),
    visibility: "private",
  });
  if (!created.ok) throw new Error(created.error.message);
  host!.seatId = created.seatId;
  host!.token = created.token;
  host!.room = created.room;
  for (const [i, guest] of guests.entries()) {
    const joined = await guest.socket.emitWithAck("room:join", { code: created.room.code.toLowerCase(), name: names[i + 1]! });
    if (!joined.ok) throw new Error(joined.error.message);
    guest.seatId = joined.seatId;
    guest.token = joined.token;
    guest.room = joined.room;
  }
  return browsers;
}

async function startGame(browsers: Browser[]): Promise<void> {
  const reply = await browsers[0]!.socket.emitWithAck("game:start");
  if (!reply.ok) throw new Error(reply.error.message);
  await until(() => browsers.every((b) => b.state), "the game to start everywhere");
}

/** Sends a move from this browser and waits until every browser has received it; null: the rules refused it. */
async function trySend(from: Browser, everyone: Browser[], action: unknown): Promise<number | null> {
  const reply = await from.socket.emitWithAck("game:move", { action } as never);
  if (!reply.ok && reply.error.code === "against-rules") return null;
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

  it("gives the seat again, not a second one, to who asks again because the answer was lost", async () => {
    const [ana, first] = await Promise.all([openBrowser("Ana"), openBrowser("Ben")]);
    const created = await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    const { code } = created.room;
    const ticket = "0123456789abcdef".repeat(2);
    const joined = await first!.socket.emitWithAck("room:join", { code, name: "Ben", ticket });
    if (!joined.ok) throw new Error(joined.error.message);
    expect(joined.game).toBeNull();

    // His old connection may still look alive to the server.
    const second = await openBrowser("Ben");
    const again = await second.socket.emitWithAck("room:join", { code: ` ${code.toLowerCase()} `, name: "Ben", ticket });
    if (!again.ok) throw new Error(again.error.message);
    expect([again.seatId, again.token]).toEqual([joined.seatId, joined.token]);
    expect(again.room.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);

    // The host started while he was gone: he gets the game too.
    expect(await ana!.socket.emitWithAck("game:start")).toMatchObject({ ok: true });
    second.socket.disconnect();
    const third = await openBrowser("Ben");
    const late = await third.socket.emitWithAck("room:join", { code, name: "Ben", ticket });
    expect(late).toMatchObject({ ok: true, seatId: joined.seatId, game: { moves: [] } });

    // Only his ticket does that.
    const eve = await openBrowser("Eve");
    for (const other of ["f".repeat(32), "", "short", undefined]) {
      expect(await eve.socket.emitWithAck("room:join", { code, name: "Eve", ...(other === undefined ? {} : { ticket: other }) })).toMatchObject({ ok: false });
    }
  });

  it("a ticket whose seat was given up takes a new seat", async () => {
    const [ana, ben] = await Promise.all([openBrowser("Ana"), openBrowser("Ben")]);
    const created = await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    const request = { code: created.room.code, name: "Ben", ticket: "ab".repeat(16) };
    const joined = await ben!.socket.emitWithAck("room:join", request);
    expect(await ben!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    const again = await ben!.socket.emitWithAck("room:join", request);
    if (!joined.ok || !again.ok) throw new Error("not joined");
    expect(again.seatId).not.toBe(joined.seatId);
    expect(again.room.seats).toHaveLength(2);
  });

  it("shows everyone a colour a player picks, and refuses one that is taken", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    const [, , green, orange] = PLAYER_COLORS.map((c) => c.value);
    expect(await ben!.socket.emitWithAck("seat:color", { color: green! })).toEqual({ ok: true });
    await until(() => ana!.room?.seats[1]?.color === green, "Ana to see Ben's colour");
    expect(ben!.room!.seats[1]!.color).toBe(green);

    expect(await ana!.socket.emitWithAck("seat:color", { color: green! })).toMatchObject({ ok: false, error: { code: "color-taken" } });
    expect(await ana!.socket.emitWithAck("seat:color", { color: "red" })).toMatchObject({ ok: false, error: { code: "bad-message" } });
    expect(await ana!.socket.emitWithAck("seat:color", {} as never)).toMatchObject({ ok: false, error: { code: "bad-message" } });

    await startGame([ana!, ben!]);
    expect(ben!.start!.seats[1]!.color).toBe(green);
    expect(await ben!.socket.emitWithAck("seat:color", { color: orange! })).toMatchObject({ ok: false, error: { code: "game-started" } });
  });

  it("gives a colour two players ask for at once to one of them only, and a watcher can't pick", async () => {
    const [ana, ben, watcher] = await Promise.all([openBrowser("Ana"), openBrowser("Ben"), openBrowser("Wes")]);
    const created = await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    const joined = await ben!.socket.emitWithAck("room:join", { code: created.room.code, name: "Ben" });
    expect(joined.ok).toBe(true);
    expect(await watcher!.socket.emitWithAck("room:watch", { code: created.room.code })).toMatchObject({ ok: true });
    const pink = PLAYER_COLORS[5]!.value;

    const replies = await Promise.all([
      ana!.socket.emitWithAck("seat:color", { color: pink }),
      ben!.socket.emitWithAck("seat:color", { color: pink }),
    ]);
    expect(replies.filter((r) => r.ok)).toHaveLength(1);
    expect(replies.find((r) => !r.ok)).toMatchObject({ error: { code: "color-taken" } });

    expect(await watcher!.socket.emitWithAck("seat:color", { color: PLAYER_COLORS[6]!.value })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
  });

  it("before the start, keeps a lost player's seat for a while, then gives it up", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    ben!.socket.disconnect();
    await until(() => ana!.room?.away.length === 1, "Ben to be away");
    expect(ana!.room!.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);
    await until(() => ana!.room?.seats.length === 1, "Ben's seat to be given up");
    expect(ana!.room!.away).toEqual([]);

    const again = await openBrowser();
    expect(await again.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ben!.token })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
  });

  it("before the start, a player back in time keeps the seat", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    ben!.socket.disconnect();
    await until(() => ana!.room?.away.length === 1, "Ben to be away");
    const back = await openBrowser();
    const reply = await back.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ben!.token });
    expect(reply).toMatchObject({ ok: true, seatId: ben!.seatId, game: null });
    await until(() => ana!.room?.away.length === 0, "Ben to be back");
    await new Promise((resolve) => setTimeout(resolve, GRACE_MS * 2));
    expect(ana!.room!.seats).toHaveLength(2);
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
    expect(listed).toEqual({ ok: true, rooms: [{ code: created.room.code, host: "Cy", players: 1, bots: 0, maxPlayers: 3, started: false, themeId: "city" }] });
  });

  it(`stops a connection guessing codes after ${MAX_WRONG_GUESSES} wrong ones`, async () => {
    const [ana] = await room("Ana", "Ben");
    const guesser = await openBrowser();
    for (let i = 0; i < MAX_WRONG_GUESSES; i++) {
      const reply = await (i % 2
        ? guesser.socket.emitWithAck("room:watch", { code: "ZZZZZZ" })
        : guesser.socket.emitWithAck("room:join", { code: "ZZZZZZ", name: "Eve" }));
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

describe("limits that a new connection doesn't reset", () => {
  const HERE = "203.0.113.7";
  const ELSEWHERE = "198.51.100.9";
  const create = (from: Browser) => from.socket.emitWithAck("room:create", { name: "Eve", maxPlayers: 2, visibility: "private" });
  /** Tries wrong codes, a few to a connection, until the address may try no more; how many were looked up. */
  async function useUpCodes(how: "room:watch" | "room:join" | "room:rejoin" = "room:watch"): Promise<number> {
    for (let tried = 0; ; tried++) {
      const eve = await openBrowser(undefined, HERE);
      const reply = await eve.socket.emitWithAck(how as "room:join", { code: "ZZZZZZ", name: "Eve", token: "guess" } as never);
      eve.socket.disconnect();
      if (!reply.ok && reply.error.code === "too-many-guesses") return tried;
      if (tried > 100) throw new Error("Never refused");
    }
  }

  it("wrong room codes: reconnecting gives no more of them, and other addresses aren't held back", async () => {
    const made = await create(await openBrowser(undefined, ELSEWHERE)); // with a free seat
    if (!made.ok) throw new Error(made.error.message);
    const { code } = made.room;
    expect(await useUpCodes()).toBe(WRONG_CODES.burst);
    // Nor by joining, or guessing a token.
    const eve = await openBrowser(undefined, HERE);
    expect(await eve.socket.emitWithAck("room:join", { code, name: "Mallory" })).toMatchObject({ ok: false, error: { code: "too-many-guesses" } });
    expect(await eve.socket.emitWithAck("room:rejoin", { code, seatId: made.seatId, token: "guess" })).toMatchObject({ ok: false, error: { code: "too-many-guesses" } });
    expect((await (await openBrowser(undefined, ELSEWHERE)).socket.emitWithAck("room:watch", { code })).ok).toBe(true);
  });

  it.each(["room:join", "room:rejoin"] as const)("wrong codes in %s count too", async (how) => {
    expect(await useUpCodes(how)).toBe(WRONG_CODES.burst);
  });

  describe("coming back to a seat is no guess", () => {
    const signer = new Signer("a-long-secret-key-for-tests");
    const back = (from: Browser, moves = from.moves.length) => ({ code: from.room!.code, seatId: from.seatId, token: from.token, moves });
    const restart = async () => {
      const { address } = server;
      server.stop();
      await until(() => sockets.every((socket) => !socket.connected), "the browsers to see the server gone");
      await startServer(address, {}, { signer });
    };
    beforeEach(async () => {
      server.stop();
      await startServer(undefined, {}, { signer });
    });

    it("when the server lost the room: not for a guesser's neighbour, nor for forty players of one school", async () => {
      const browsers = await room("Ana", "Ben");
      await startGame(browsers);
      const [ana] = browsers;
      await restart();
      await useUpCodes();
      const one = await openBrowser(undefined, HERE);
      // The page sends its copy after this answer (`restoreAfter` in the client).
      for (let i = 0; i < WRONG_CODES.burst + 10; i++) expect(await one.socket.emitWithAck("room:rejoin", back(ana!))).toMatchObject({ ok: false, error: { code: "not-found" } });
      expect(await one.socket.emitWithAck("room:restore", backupOf(ana!))).toMatchObject({ ok: true, seatId: ana!.seatId });
    });

    it("forty coming back use up nothing: a friend's code still works from there", async () => {
      const browsers = await room("Ana", "Ben");
      await startGame(browsers);
      await restart();
      for (let i = 0; i < WRONG_CODES.burst + 10; i++) await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:rejoin", back(browsers[0]!));
      const made = await create(await openBrowser(undefined, ELSEWHERE));
      if (!made.ok) throw new Error(made.error.message);
      expect((await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:watch", { code: made.room.code })).ok).toBe(true);
    });

    it("a page with no copy, whose connection was lost as the game began, gets its seat in the game another opened again", async () => {
      const browsers = await room("Ana", "Ben", "Cy");
      const [ana, ben, cy] = browsers;
      await startGame(browsers);
      await restart();
      expect((await (await openBrowser()).socket.emitWithAck("room:restore", backupOf(ana!))).ok).toBe(true);
      const again = await openBrowser();
      const { code } = ana!.room!;
      const nobody = { ...back(ben!, 0), seatId: "nobody", token: signer.tokenFor(code, "nobody") };
      for (const wrong of [nobody, { ...back(ben!, 0), token: cy!.token }, back(ben!, 1)]) expect((await again.socket.emitWithAck("room:rejoin", wrong)).ok).toBe(false);
      expect(await again.socket.emitWithAck("room:rejoin", back(ben!, 0))).toMatchObject({ ok: true, seatId: ben!.seatId, game: { moves: [] } });
      expect(store.get(code)!.away).toEqual([cy!.seatId]);
    });

    it("nor when another browser opened the game again first: the page sends its copy, which must agree", async () => {
      const browsers = await room("Ana", "Ben", "Cy");
      const [ana, ben, cy] = browsers;
      await startGame(browsers);
      const early = structuredClone(backupOf(ana!));
      await send(ana!, browsers, { type: "roll" });
      await restart();
      const first = await openBrowser();
      const opened = await first.socket.emitWithAck("room:restore", early);
      if (!opened.ok) throw new Error(opened.error.message);
      adopt(first, opened);
      const { code } = ana!.room!;
      await useUpCodes();
      const again = await openBrowser(undefined, HERE);
      expect(await again.socket.emitWithAck("room:rejoin", back(ben!))).toMatchObject({ ok: false, error: { code: "not-in-room" } });
      // Another seat's token proves nothing.
      expect(await again.socket.emitWithAck("room:rejoin", { ...back(ben!), token: cy!.token })).toMatchObject({ ok: false, error: { code: "too-many-guesses" } });
      expect(await again.socket.emitWithAck("room:restore", backupOf(ben!))).toMatchObject({ ok: true, seatId: ben!.seatId });
      expect(store.get(code)!.away).toEqual([cy!.seatId]);
    });
  });

  it("open rooms: those opened from a copy, or come back to after a restart, count too", async () => {
    const storage = new MemoryStorage();
    server.stop();
    await startServer(undefined, {}, { saved: new SavedRooms(storage) });
    const copies: RoomBackup[] = [];
    const lobbies: Array<{ code: string; token: string }> = [];
    for (let i = 0; i < MAX_ROOMS_AN_ADDRESS / 2; i++) {
      const browsers = await room("Ana", "Ben");
      await startGame(browsers);
      copies.push(backupOf(browsers[0]!));
      store.close(browsers[0]!.room!.code);
      const lobby = await create(await openBrowser());
      if (!lobby.ok) throw new Error(lobby.error.message);
      lobbies.push({ code: lobby.room.code, token: lobby.token });
    }
    const { address } = server;
    server.stop();
    await startServer(address, {}, { saved: new SavedRooms(storage) });
    for (const copy of copies) expect((await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:restore", copy)).ok).toBe(true);
    for (const lobby of lobbies.slice(1)) expect((await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:rejoin", lobby)).ok).toBe(true);
    expect((await create(await openBrowser(undefined, HERE))).ok).toBe(true);
    // The twentieth was that one; the last lobby is theirs whatever the count says.
    expect(await create(await openBrowser(undefined, HERE))).toMatchObject({ ok: false, error: { code: "server-busy" } });
    expect((await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:rejoin", lobbies[0]!)).ok).toBe(true);
  });

  it("a player on the same network as a guesser still gets their seat back", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const [ana, ben] = browsers;
    ben!.socket.disconnect();
    await until(() => ana!.room!.away.length === 1, "Ben to be away");
    await useUpCodes();
    const back = await openBrowser(undefined, HERE);
    expect(await back.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, seatId: ben!.seatId, token: ben!.token })).toMatchObject({ ok: true, seatId: ben!.seatId });
  });

  it("open rooms: one address can't take them all, and closing one makes space", async () => {
    const eves: Browser[] = [];
    for (let i = 0; i < MAX_ROOMS_AN_ADDRESS; i++) {
      eves.push(await openBrowser(undefined, HERE));
      expect((await create(eves.at(-1)!)).ok).toBe(true);
    }
    const more = await openBrowser(undefined, HERE);
    expect(await create(more)).toMatchObject({ ok: false, error: { code: "server-busy" } });
    expect((await create(await openBrowser(undefined, ELSEWHERE))).ok).toBe(true);
    // Joining a friend's room is no new room.
    const friend = await create(await openBrowser(undefined, ELSEWHERE));
    if (!friend.ok) throw new Error(friend.error.message);
    expect((await more.socket.emitWithAck("room:join", { code: friend.room.code, name: "Friend" })).ok).toBe(true);
    await more.socket.emitWithAck("room:leave");
    await eves[0]!.socket.emitWithAck("room:leave");
    expect((await create(more)).ok).toBe(true);
  });

  it("saved rows: what is done over many connections shares what one address may use, whatever they do", async () => {
    server.stop();
    const storage = new MemoryStorage();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await startServer(undefined, {}, { saved: new SavedRooms(storage, undefined, undefined, { room: 1_000, address: 40 }) });
    const isSaved = (code: string) => storage.texts.has(`room/${code}`);
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const copy = backupOf(browsers[0]!);
    for (const b of browsers) await b.socket.emitWithAck("room:leave");
    store.close(copy.room.code);
    for (let i = 0; i < 30; i++) {
      const eve = await openBrowser(undefined, HERE);
      await create(eve);
      await eve.socket.emitWithAck("room:leave");
      eve.socket.disconnect();
    }
    const again = await create(await openBrowser(undefined, HERE));
    expect(again.ok && isSaved(again.room.code)).toBe(false);
    expect((await (await openBrowser(undefined, HERE)).socket.emitWithAck("room:restore", copy)).ok).toBe(true);
    expect(isSaved(copy.room.code)).toBe(false);
    const other = await create(await openBrowser(undefined, ELSEWHERE));
    expect(other.ok && isSaved(other.room.code)).toBe(true);
  });

  it("saved rows: a lost connection counts for its address too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    server.stop();
    const storage = new MemoryStorage();
    await startServer(undefined, { emptyRoomMs: 5_000 }, { saved: new SavedRooms(storage, undefined, undefined, { room: 1_000, address: 12 }) });
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    const { code } = ana!.room!;
    // Each end of a connection that leaves nobody there saves since when.
    ben!.socket.disconnect();
    ana!.socket.disconnect();
    for (let i = 0; i < 20; i++) {
      await until(() => store.get(code)!.away.length === 2, "everyone to be away");
      const eve = await openBrowser(undefined, HERE);
      expect((await eve.socket.emitWithAck("room:rejoin", { code, token: ana!.token })).ok).toBe(true);
      eve.socket.disconnect();
    }
    const made = await create(await openBrowser(undefined, HERE));
    expect(made.ok && storage.texts.has(`room/${made.room.code}`)).toBe(false);
    expect(storage.rows).toBeLessThan(30);
  });

  it("a game that is back takes the place of the lobby that was saved: a stranger there is told, a player there comes back to it, and nobody's seat is given up", async () => {
    const storage = new MemoryStorage();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const signer = new Signer("a-long-secret-key-for-tests");
    server.stop();
    // Only the lobby with Ana and Ben is saved.
    await startServer(undefined, {}, { signer, saved: new SavedRooms(storage, undefined, undefined, { room: 2, address: 1_000 }) });
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, , cy] = browsers;
    await startGame(browsers);
    const { code } = ana!.room!;
    const { address } = server;
    server.stop();
    await until(() => browsers.every((b) => !b.socket.connected), "the browsers to see the server gone");
    await startServer(address, { restartGraceMs: 100, emptyRoomMs: 5_000 }, { signer, saved: new SavedRooms(storage) });
    const zed = await openBrowser();
    const closed = vi.fn();
    zed.socket.on("room:closed", closed);
    expect((await zed.socket.emitWithAck("room:join", { code, name: "Zed" })).ok).toBe(true);
    // Ana's page has no move yet, so she got the lobby.
    const first = await openBrowser();
    const [told, dropped] = [vi.fn(), vi.fn()];
    first.socket.on("room:closed", told);
    first.socket.on("disconnect", dropped);
    expect(await first.socket.emitWithAck("room:rejoin", { code, seatId: ana!.seatId, token: ana!.token, moves: 0 })).toMatchObject({ ok: true, game: null });
    const back = await openBrowser();
    expect(await back.socket.emitWithAck("room:restore", backupOf(cy!))).toMatchObject({ ok: true, seatId: cy!.seatId });
    await until(() => closed.mock.calls.length > 0, "the stranger to be told");
    // A dropped connection is what a page comes back from by itself; "closed" would cost her the seat.
    await until(() => dropped.mock.calls.length > 0 && first.socket.connected, "Ana's connection to be back");
    expect(told).not.toHaveBeenCalled();
    const reply = await first.socket.emitWithAck("room:rejoin", { code, seatId: ana!.seatId, token: ana!.token, moves: 0 });
    expect(reply).toMatchObject({ ok: true, seatId: ana!.seatId, game: { moves: [] } });
    expect((await zed.socket.emitWithAck("room:watch", { code })).ok).toBe(true);
    await new Promise((done) => setTimeout(done, 200));
    expect(store.get(code)!.seats.map((seat) => seat.name)).toEqual(["Ana", "Ben", "Cy"]);
  });

  it("big messages: refused ones are never read, on however many connections they come", async () => {
    server.stop();
    await startServer(undefined, { rateLimits: true });
    const big = "x".repeat(1_990_000);
    const parse = vi.spyOn(JSON, "parse");
    onTestFinished(() => void parse.mockRestore());
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      const eve = await openBrowser(undefined, HERE);
      for (let j = 0; j < 5; j++) {
        const reply = await eve.socket.emitWithAck("room:restore", big as never);
        codes.push(reply.ok ? "ok" : reply.error.code);
      }
      eve.socket.disconnect();
    }
    // Three of the largest fit what an address may send at once; each was read, and is no copy of a game.
    expect(codes.filter((code) => code === "bad-message")).toHaveLength(3);
    expect(codes.filter((code) => code === "too-fast")).toHaveLength(47);
    expect(parse.mock.calls.filter(([text]) => text.length > 1_000_000)).toHaveLength(3);
    const other = await openBrowser(undefined, ELSEWHERE);
    expect(await other.socket.emitWithAck("room:restore", big as never)).toMatchObject({ ok: false, error: { code: "bad-message" } });
  });

  describe("long messages", () => {
    beforeEach(async () => {
      server.stop();
      await startServer(undefined, { rateLimits: true });
    });
    /** Texts longer than this that the server read. */
    const readOver = (length: number) => {
      const parse = vi.spyOn(JSON, "parse");
      onTestFinished(() => void parse.mockRestore());
      return () => parse.mock.calls.filter(([text]) => typeof text === "string" && text.length > length).length;
    };

    it("many of a middling size are few too, and so are recordings", async () => {
      for (const [event, chars, eachConnection] of [["game:move", 39_000, 30], ["chat:voice", 400_000, 2]] as const) {
        const from = event === "game:move" ? HERE : ELSEWHERE;
        const read = readOver(chars - 1);
        const most = Math.floor(LONG_TEXT.burst / chars);
        const connections = Math.ceil((2 * most) / eachConnection);
        const answers = await Promise.all(
          Array.from({ length: connections }, async () => {
            const eve = await openBrowser(undefined, from);
            return Promise.all(Array.from({ length: eachConnection }, () => eve.socket.emitWithAck(event as "game:move", "x".repeat(chars) as never)));
          }),
        );
        expect(answers.flat().filter((reply) => !reply.ok && reply.error.code === "too-fast").length, event).toBeGreaterThanOrEqual(connections * eachConnection - most - 1);
        // One more may have come back while they were sent.
        expect(read(), event).toBeGreaterThanOrEqual(most - 1);
        expect(read(), event).toBeLessThanOrEqual(most + 1);
        vi.restoreAllMocks();
      }
    });

    it("whoever goes on sending them loses the connection, though none is read", async () => {
      const read = readOver(2_000);
      /** A connection, how to send on it without waiting for an answer, and whether the server cut it. */
      const flooder = async () => {
        const { socket } = await openBrowser(undefined, HERE);
        const cut = vi.fn();
        socket.on("disconnect", cut);
        const send = (event: string, chars: number, times: number) => {
          for (let i = 0; i < times; i++) (socket.emit as (event: string, what: string) => void).call(socket, event, "x".repeat(chars));
        };
        return { socket, cut, send };
      };
      // Too long for what they are.
      const one = await flooder();
      one.send("offer:looking", 50_000, ABUSE_REFUSALS);
      await until(() => one.cut.mock.calls.length > 0, "the line to be cut");
      expect(read()).toBe(0);

      // Of a size that is read, and each kind within its speed, but the address has sent all it may.
      const copies = Array.from({ length: 4 }, () => openBrowser(undefined, HERE).then(({ socket }) => socket.emitWithAck("room:restore", "x".repeat(1_490_000) as never)));
      await Promise.all(copies);
      const before = read();
      const two = await flooder();
      two.send("call:signal", 39_000, 60);
      two.send("game:move", 39_000, 30);
      await two.socket.emitWithAck("rooms:list");
      expect(two.cut).not.toHaveBeenCalled();
      const few = read() - before;
      expect(few).toBeLessThanOrEqual(5);
      two.send("offer:looking", 39_000, 10);
      two.send("chat:send", 39_000, few);
      await until(() => two.cut.mock.calls.length > 0, "the line to be cut");
    });
  });

  it("rooms opened again from a copy count too, so copies of old games can't fill the server", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const copy = backupOf(browsers[0]!);
    for (const b of browsers) b.socket.disconnect();
    await until(() => store.size === 0, "the empty room to close");
    for (let i = 0; i < MAX_ROOMS_AN_ADDRESS; i++) await create(await openBrowser(undefined, HERE));
    const eve = await openBrowser(undefined, HERE);
    expect(await eve.socket.emitWithAck("room:restore", copy)).toMatchObject({ ok: false, error: { code: "server-busy" } });
    expect(store.size).toBe(MAX_ROOMS_AN_ADDRESS);
    expect((await (await openBrowser(undefined, ELSEWHERE)).socket.emitWithAck("room:restore", copy)).ok).toBe(true);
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
    stays.socket.on("room:closed", (c) => closed.push(c.code));
    goes.socket.on("room:closed", (c) => closed.push(`goes ${c.code}`));
    for (const watcher of [stays, goes]) expect((await watcher.socket.emitWithAck("room:watch", { code })).ok).toBe(true);

    expect(await goes.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    expect(await goes.socket.emitWithAck("room:leave")).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    await ana!.socket.emitWithAck("room:leave");
    await ben!.socket.emitWithAck("room:leave");
    await until(() => closed.length > 0, "the watcher to hear the room closed");
    expect(closed).toEqual([code]);
    // Nobody is left in it: another room may get its code one day.
    expect(server.hub.members(code)).toEqual([]);
    // No longer watching: it may now create a room of its own.
    expect((await stays.socket.emitWithAck("room:create", { name: "Cy", maxPlayers: 2, visibility: "public" })).ok).toBe(true);
  });
});

/** What a browser does with the game it gets back: replay it from the start, as every browser played it. */
function adopt(browser: Browser, joined: Rejoined): void {
  browser.seatId = joined.seatId;
  browser.token = joined.token;
  browser.room = joined.room;
  if (!joined.game) return;
  browser.start = joined.game.start;
  browser.moves = [...joined.game.moves];
  browser.refused = [];
  let state = startOnlineGame(joined.game.start);
  for (const move of joined.game.moves) {
    const result = applyMove(state, move);
    if (result.ok) state = result.state;
    else browser.refused.push(move.seq);
  }
  browser.state = state;
}

/**
 * Online only the server closes an auction, when its countdown runs out: a
 * random player who would close one waits for the server instead.
 */
async function serverCloses(browsers: Browser[]): Promise<void> {
  await until(
    () => browsers.every((b) => b.state!.turn.stage.type !== "auction") && browsers.every((b) => b.moves.length === browsers[0]!.moves.length),
    "the server to close the auction",
  );
}

/** Plays `count` random allowed moves, each from its player's own browser. */
async function playRandom(browsers: Browser[], count: number, seed = "moves"): Promise<void> {
  let rng = seedRng(seed);
  const random = () => {
    const [value, next] = nextFloat(rng);
    rng = next;
    return value;
  };
  for (let i = 0; i < count; i++) {
    const step = randomStep(browsers[0]!.state!, random, true);
    if (!step) return;
    if (step.action.type === "closeAuction") {
      await serverCloses(browsers);
      continue;
    }
    // The random players sometimes try what the rules refuse (an empty offer).
    await trySend(browsers.find((b) => b.seatId === step.playerId)!, browsers, step.action);
  }
}

/** A browser's copy of its room, as the page keeps it to send after a server restart. */
const backupOf = (browser: Browser): RoomBackup => ({
  room: browser.room!,
  seatId: browser.seatId,
  token: browser.token,
  game: { start: browser.start!, moves: browser.moves } satisfies GameSoFar,
});

/** Waits until a browser's socket has connected again on its own. */
const reconnected = (browser: Browser) => until(() => browser.socket.connected, "the browser to reconnect");

describe("coming back during a game", () => {
  it("keeps a lost player's seat, marked away; the seat's token brings them back to the same game", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 20);

    // Ben's connection drops: the socket reconnects by itself, as a new connection without a seat.
    dropLine(ben!.socket);
    await until(() => ana!.room?.away.includes(ben!.seatId) === true, "Ben to be away");
    // The game goes on meanwhile: a move Ben's old connection never got.
    await reconnected(ben!);
    expect(await ben!.socket.emitWithAck("game:move", { action: { type: "endTurn" } })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });

    const reply = await ben!.socket.emitWithAck("room:rejoin", { code: ana!.room!.code.toLowerCase(), token: ben!.token });
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(ben!, reply);
    expect(ben!.seatId).toBe(browsers[1]!.seatId);
    expect(json(ben!.state)).toEqual(json(ana!.state));
    await until(() => ana!.room?.away.length === 0, "Ben to be back");
    expect(ana!.room!.seats).toHaveLength(3);

    // And he plays on with everyone.
    await playRandom(browsers, 30, "after");
    expect(json(ben!.state)).toEqual(json(ana!.state));
    expect(json(cy!.state)).toEqual(json(ana!.state));
  });

  it("a new tab with the token takes the seat from the old one, which is told", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    const replaced = new Promise<void>((resolve) => ben!.socket.once("seat:replaced", resolve));

    const tab = await openBrowser();
    const reply = await tab.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ben!.token });
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(tab, reply);
    await replaced;
    expect(await ben!.socket.emitWithAck("game:move", { action: { type: "endTurn" } })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
    // The old tab closing later doesn't mark the seat away.
    ben!.socket.disconnect();
    await send(ana!, [ana!, tab], { type: "roll" });
    expect(store.get(ana!.room!.code)!.away).toEqual([]);
    expect(json(tab.state)).toEqual(json(ana!.state));
  });

  it("a player back before the server noticed the loss stays here when the old line is given up", async () => {
    server.stop();
    await startServer(undefined, {}, {}, { pingEveryMs: 50, silentMs: 250 });
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    const code = ana!.room!.code;
    const givenUp = vi.spyOn(server.hub.members(code)[1]!, "disconnect");
    const replaced = vi.fn();
    ben!.socket.on("seat:replaced", replaced);

    // The network goes, and only the page knows.
    killLine(ben!.socket);
    ben!.socket.networkLost();
    ben!.socket.connect();
    const reply = await ben!.socket.emitWithAck("room:rejoin", { code, token: ben!.token });
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(ben!, reply);
    expect(givenUp).not.toHaveBeenCalled();

    await until(() => givenUp.mock.calls.length > 0, "the server to give up the old line");
    expect(store.get(code)!.away).toEqual([]);
    expect(server.hub.members(code)).toHaveLength(2);
    expect(replaced).not.toHaveBeenCalled();
    await send(ana!, browsers, { type: "roll" });
    expect(json(ben!.state)).toEqual(json(ana!.state));
  });

  it("refuses a wrong token, and counts a wrong code as a guess", async () => {
    const [ana] = await room("Ana", "Ben");
    const other = await openBrowser();
    expect(await other.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: "made-up" })).toMatchObject({
      ok: false,
      error: { code: "not-in-room" },
    });
    for (let i = 0; i < MAX_WRONG_GUESSES; i++) await other.socket.emitWithAck("room:rejoin", { code: "ZZZZZZ", token: "x" });
    expect(await other.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ana!.token })).toMatchObject({
      ok: false,
      error: { code: "too-many-guesses" },
    });
  });

  it("closes a started room also when the last one connected leaves while the others are away", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    await startGame(browsers);
    const { code } = ana!.room!;
    ben!.socket.disconnect();
    cy!.socket.disconnect();
    await until(() => ana!.room!.away.length === 2, "Ben and Cy to be away");
    await ana!.socket.emitWithAck("room:leave");
    expect(store.get(code)).toBeDefined();
    await until(() => store.get(code) === undefined, "the empty room to close");
  });

  it("closes a started room when no player has been connected for a while", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const code = browsers[0]!.room!.code;
    browsers[0]!.socket.disconnect();
    browsers[1]!.socket.disconnect();
    await until(() => store.get(code) === undefined, "the empty room to close");
  });

  it("keeps a started room open while anyone is connected, even long after the others left", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    const code = browsers[0]!.room!.code;
    browsers[1]!.socket.disconnect();
    await new Promise((resolve) => setTimeout(resolve, EMPTY_MS * 2));
    expect(store.get(code)!.seats).toHaveLength(2);
    expect(store.get(code)!.away).toEqual([browsers[1]!.seatId]);
  });
});

/** A game between these players on a server with a short turn clock (in ms). */
async function timedGame(names: string[], clockTimes: Partial<ClockTimes>, options: ConnectionOptions = {}): Promise<Browser[]> {
  server.stop();
  await startServer(undefined, { ...options, clockTimes: { auctionMs: AUCTION_CLOSE_MS, ...clockTimes } });
  const browsers = await room(...names);
  await startGame(browsers);
  return browsers;
}

/** The last clock each browser heard. */
function clocksOf(browsers: Browser[]): Map<Browser, ClockView | null> {
  const heard = new Map<Browser, ClockView | null>();
  for (const b of browsers) b.socket.on("room:clock", (clock) => heard.set(b, clock));
  return heard;
}

/** The server's removal moves every browser received. */
const removals = (browser: Browser) =>
  browser.moves.filter((m) => m.playerId === SERVER_ID && m.action.type === "removePlayer").map((m) => m.action);

describe("leaving and the turn clock", () => {
  it("a player who leaves a game in play is taken out of it at once, by a move from the server", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    await startGame(browsers);
    expect(await ben!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await until(() => removals(ana!).length === 1 && removals(cy!).length === 1, "Ben's removal");
    expect(removals(ana!)).toEqual([{ type: "removePlayer", playerId: ben!.seatId, reason: "left" }]);
    expect(ana!.state!.players[1]).toMatchObject({ bankrupt: true, removed: "left" });
    expect(json(cy!.state)).toEqual(json(ana!.state));
  });

  it("the last opponent leaving ends the game: the other player wins", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await ana!.socket.emitWithAck("room:leave");
    await until(() => ben!.state!.status === "finished", "the game to end");
    expect(ben!.state!.winnerId).toBe(ben!.seatId);
  });

  it("no player can send the server's moves", async () => {
    const browsers = await room("Ana", "Ben");
    await startGame(browsers);
    for (const action of [
      { type: "closeAuction" },
      { type: "removePlayer", playerId: browsers[1]!.seatId, reason: "idle" },
      { type: "openKick", playerId: browsers[0]!.seatId },
    ] as const) {
      expect(await browsers[0]!.socket.emitWithAck("game:move", { action })).toMatchObject({ ok: false, error: { code: "server-only" } });
    }
    expect(browsers[1]!.moves).toEqual([]);
  });

  it("removes a player who doesn't play in time, and tells everyone the clock", async () => {
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 300 });
    const [ana, ben] = browsers;
    const heard = clocksOf(browsers);
    // Ana plays once: her count starts again from that move.
    await send(ana!, browsers, { type: "roll" });
    await until(() => heard.get(ben!)?.playerId === ana!.seatId, "Ben to hear the clock");
    expect(heard.get(ben!)).toMatchObject({ reason: "idle", canExtend: false });
    await until(() => removals(ben!).length === 1, "Ana's removal");
    expect(removals(ben!)).toEqual([{ type: "removePlayer", playerId: ana!.seatId, reason: "idle" }]);
    expect(ben!.state!.status).toBe("finished");
    await until(() => heard.get(ben!) === null, "the clock to stop");
  });

  it("removes a player whose connection is lost on their turn and who isn't back in time", async () => {
    const browsers = await timedGame(["Ana", "Ben", "Cy"], { idleMs: 5000, returnMs: 200 });
    const [ana, ben, cy] = browsers;
    const heard = clocksOf([ben!, cy!]);
    ana!.socket.disconnect();
    await until(() => heard.get(ben!)?.reason === "disconnected", "Ben to see Ana's connection lost");
    expect(heard.get(ben!)).toMatchObject({ playerId: ana!.seatId, canExtend: true });
    expect(heard.get(ben!)!.removeInMs).toBeLessThanOrEqual(200);
    await until(() => removals(ben!).length === 1, "Ana's removal");
    expect(removals(ben!)).toEqual([{ type: "removePlayer", playerId: ana!.seatId, reason: "disconnected" }]);
    // The turn passed to Ben, whose clock now runs.
    expect(ben!.state!.players[ben!.state!.currentPlayerIndex]!.id).toBe(ben!.seatId);
    expect(json(cy!.state)).toEqual(json(ben!.state));
  });

  it("another player may give the extra minute, once; never the player themselves", async () => {
    const browsers = await timedGame(["Ana", "Ben", "Cy"], { idleMs: 700, returnMs: 150, extraMs: 400, kickAfterMs: 300 });
    const [ana, ben, cy] = browsers;
    const heard = clocksOf([ben!, cy!]);
    ana!.socket.disconnect();
    await until(() => heard.get(ben!)?.canExtend === true, "the extra minute to be offered");

    expect(await ben!.socket.emitWithAck("clock:extend")).toEqual({ ok: true });
    expect(await cy!.socket.emitWithAck("clock:extend")).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    await until(() => heard.get(cy!)?.canExtend === false, "Cy to see the minute given");
    expect(heard.get(cy!)!.removeInMs).toBeGreaterThan(300);
    // Past the 150 ms she had without it, Ana is still in.
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(removals(ben!)).toEqual([]);
    await until(() => removals(ben!).length === 1, "Ana's removal after the extra time");
  });

  it("a player back in time keeps playing, with the time to move", async () => {
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 5000, returnMs: 300 });
    const [ana, ben] = browsers;
    const heard = clocksOf([ben!]);
    dropLine(ana!.socket);
    await until(() => heard.get(ben!)?.reason === "disconnected", "Ben to see Ana's connection lost");
    await reconnected(ana!);
    const reply = await ana!.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ana!.token });
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(ana!, reply);
    await until(() => heard.get(ben!)?.reason === "idle", "Ben to see Ana back");
    expect(heard.get(ben!)!.removeInMs).toBeLessThanOrEqual(300);
    await send(ana!, browsers, { type: "roll" });
    expect(removals(ben!)).toEqual([]);
    expect(heard.get(ben!)!.removeInMs).toBeGreaterThan(1000);
  });

  it("doesn't time a player who loses the connection off their turn, until their turn comes", async () => {
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 5000, returnMs: 150 });
    const [ana, ben] = browsers;
    const heard = clocksOf([ana!]);
    ben!.socket.disconnect();
    await until(() => ana!.room?.away.includes(ben!.seatId) === true, "Ben to be away");
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(removals(ana!)).toEqual([]);
    expect(heard.get(ana!)?.playerId).toBe(ana!.seatId);
  });

  it("opens the vote to kick a player who doesn't play; when all the others agree they are kicked, and the host role passes on", async () => {
    const browsers = await timedGame(["Ana", "Ben", "Cy"], { idleMs: 5000, kickAfterMs: 150 });
    const [ana, ben, cy] = browsers;
    expect(ana!.room!.hostId).toBe(ana!.seatId);
    await until(() => ben!.state!.kick !== null, "the vote to kick to open");
    expect(ben!.moves.at(-1)).toMatchObject({ playerId: SERVER_ID, action: { type: "openKick", playerId: ana!.seatId } });

    await send(ben!, browsers, { type: "voteKick" });
    expect(ana!.state!.players[0]!.bankrupt).toBe(false);
    expect(ben!.state!.kick?.votes).toEqual([ben!.seatId]);
    await send(cy!, browsers, { type: "voteKick" });

    expect(ben!.state!.players[0]).toMatchObject({ bankrupt: true, removed: "kicked" });
    expect(ben!.state!.players[ben!.state!.currentPlayerIndex]!.id).toBe(ben!.seatId);
    expect(json(cy!.state)).toEqual(json(ana!.state));
    // Ana was the host: the role goes to the next player still in the game.
    await until(() => ben!.room?.hostId === ben!.seatId && cy!.room?.hostId === ben!.seatId, "the host to change");
  });

  it("a vote that isn't unanimous removes nobody, and the player playing closes it", async () => {
    const browsers = await timedGame(["Ana", "Ben", "Cy"], { idleMs: 5000, kickAfterMs: 300 });
    const [ana, ben] = browsers;
    await until(() => ben!.state!.kick !== null, "the vote to kick to open");
    await send(ben!, browsers, { type: "voteKick" });
    await send(ana!, browsers, { type: "roll" });
    expect(ben!.state!.kick).toBeNull();
    expect(ben!.state!.players[0]!.bankrupt).toBe(false);
    expect(ben!.refused).toEqual([]);
  });

  it("a vote nobody opened is refused", async () => {
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 5000, kickAfterMs: 5000 });
    const [, ben] = browsers;
    expect(await trySend(ben!, browsers, { type: "voteKick" })).toBeNull();
    expect(ben!.state!.kick).toBeNull();
  });

  it("a refused move doesn't give a player who isn't playing more time", async () => {
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 300, kickAfterMs: 5000 });
    const [ana, ben] = browsers;
    const started = Date.now();
    while (ben!.moves.length === 0 && Date.now() - started < 1500) {
      expect(await trySend(ana!, browsers, { type: "buy" })).toBeNull();
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(ben!.moves[0]?.action).toEqual({ type: "removePlayer", playerId: ana!.seatId, reason: "idle" });
  });

  it("if the server's own move ever fails, it is tried again later, not at once for ever", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const browsers = await timedGame(["Ana", "Ben"], { idleMs: 60, kickAfterMs: 5000 }, { clockRetryMs: 300 });
    const failing = vi.spyOn(store, "serverMove").mockImplementation(() => {
      throw new Error("the clock and the rules disagree");
    });
    await until(() => failing.mock.calls.length > 0, "the server to try");
    const tried = Date.now();
    await until(() => failing.mock.calls.length > 1, "the second try");
    expect(Date.now() - tried).toBeGreaterThan(200);
    expect(logged).toHaveBeenCalledTimes(failing.mock.calls.length);
    expect(browsers[1]!.moves).toEqual([]);
    // Once it works, the game goes on.
    vi.restoreAllMocks();
    await until(() => browsers[1]!.moves.length > 0, "the server's move");
    expect(browsers[1]!.moves[0]).toMatchObject({ seq: 1, playerId: SERVER_ID });
  });

  it("closes an auction when its time runs out, as the server", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    // Ana rolls until she can decline a tile, which starts an auction.
    for (let tries = 0; tries < 30 && ana!.state!.turn.stage.type !== "auction"; tries++) {
      const state = ana!.state!;
      const playerId = state.players[state.currentPlayerIndex]!.id;
      const player = browsers.find((b) => b.seatId === playerId)!;
      const stage = state.turn.stage.type;
      const action =
        stage === "awaitingBuyDecision" ? { type: "decline" } : stage === "awaitingRoll" ? { type: "roll" } : stage === "awaitingTaxChoice" ? { type: "payTaxFlat" } : { type: "endTurn" };
      await send(player, browsers, action);
    }
    expect(ana!.state!.turn.stage.type).toBe("auction");
    await send(ben!, browsers, { type: "bid", amount: 10 });
    await serverCloses(browsers);
    const closing = ana!.moves.at(-1)!;
    expect(closing).toMatchObject({ playerId: SERVER_ID, action: { type: "closeAuction" } });
    expect(Object.values(ana!.state!.properties).some((p) => p.owner === ben!.seatId)).toBe(true);
  });
});

describe("a player's country", () => {
  it("is known to the admin page while the player is away and after they left the game, and told to no player", async () => {
    server.stop();
    const countries = new Countries();
    await startServer(undefined, { countries });
    const sent = vi.spyOn(GameSocket.prototype, "write");
    onTestFinished(() => sent.mockRestore());
    const [ana, ben, cy, eve] = [await openBrowser(undefined, undefined, "QX"), await openBrowser(undefined, undefined, "QY"), await openBrowser(), await openBrowser(undefined, undefined, "QZ")];
    const created = await ana.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "public" });
    if (!created.ok) throw new Error(created.error.message);
    const { code } = created.room;
    const join = async (browser: Browser, name: string) => {
      const reply = await browser.socket.emitWithAck("room:join", { code, name });
      if (!reply.ok) throw new Error(reply.error.message);
      return reply;
    };
    const [asBen, asCy, asEve] = [await join(ben, "Ben"), await join(cy, "Cy"), await join(eve, "Eve")];
    const where = () => [created, asBen, asCy, asEve].map(({ seatId }) => countries.of(code, seatId));
    expect(where()).toEqual(["QX", "QY", "??", "QZ"]);
    // Out of a room that waits, a player is in it no more.
    await eve.socket.emitWithAck("room:leave");
    expect(where()).toEqual(["QX", "QY", "??", "??"]);
    await ana.socket.emitWithAck("game:start");
    await ana.socket.emitWithAck("chat:send", { text: "hello" });
    await ben.socket.emitWithAck("room:leave");
    dropLine(cy.socket);
    await vi.waitFor(() => expect(store.get(code)!.away).toEqual([asCy.seatId]));
    expect(where()).toEqual(["QX", "QY", "??", "??"]);
    // Coming back from elsewhere counts.
    const again = await openBrowser(undefined, undefined, "QW");
    again.state = ana.state;
    expect((await again.socket.emitWithAck("room:rejoin", { code, token: asCy.token, moves: 0 })).ok).toBe(true);
    expect(where()).toEqual(["QX", "QY", "QW", "??"]);
    const texts = sent.mock.calls.map(([text]) => text).join("\n");
    expect(texts).toContain("Ana");
    expect(texts).not.toMatch(/"Q[WXYZ]"|country/i);
    for (const browser of [ana, again]) await browser.socket.emitWithAck("room:leave");
    expect(store.get(code)).toBeUndefined();
    expect(where()).toEqual(["??", "??", "??", "??"]);
  });
});

describe("game versions", () => {
  it("refuses a page with another version, so it can ask to reload; a development page is never refused", async () => {
    server.stop();
    await startServer(undefined, { version: "v2" });
    const refused = connect(url, "v1");
    sockets.push(refused);
    const problem = await new Promise<Error>((resolve) => refused.once("connect_error", resolve));
    expect(problem.message).toBe(OLD_VERSION);

    for (const version of ["v2", DEV_VERSION]) {
      const page = await openBrowser(version);
      expect(page.socket.connected).toBe(true);
    }
  });
});

describe("after a server restart that lost the rooms", () => {
  /**
   * The server stops as in a crash, forgetting every room: the connections
   * just drop. A new one starts in its place, and the browsers reconnect
   * by themselves.
   */
  async function restart(browsers: Browser[]): Promise<void> {
    server.stop();
    await until(() => browsers.every((b) => !b.socket.connected), "the browsers to see the server gone");
    await startServer(server.address);
    for (const browser of browsers) await reconnected(browser);
  }

  it("the browsers open the room again from their own copies, and play on", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 40);
    const before = json(ana!.state);
    // Cy missed the last move when the server stopped.
    cy!.moves.pop();

    await restart(browsers);
    const code = ana!.room!.code;
    expect(await ben!.socket.emitWithAck("room:rejoin", { code, token: ben!.token })).toMatchObject({
      ok: false,
      error: { code: "not-found" },
    });

    // Cy is back first, with one move fewer; Ana's copy then gives everyone the missing move.
    const cyBack = await cy!.socket.emitWithAck("room:restore", backupOf(cy!));
    if (!cyBack.ok) throw new Error(cyBack.error.message);
    adopt(cy!, cyBack);
    expect(cyBack.room.away).toEqual([ana!.seatId, ben!.seatId]);
    const anaBack = await ana!.socket.emitWithAck("room:restore", backupOf(ana!));
    if (!anaBack.ok) throw new Error(anaBack.error.message);
    adopt(ana!, anaBack);
    await until(() => json(cy!.state) === before, "Cy to get the move he missed");

    // Ben comes back the ordinary way? No: the server didn't know his token; his copy brings him back.
    const benBack = await ben!.socket.emitWithAck("room:restore", backupOf(ben!));
    if (!benBack.ok) throw new Error(benBack.error.message);
    adopt(ben!, benBack);
    expect(browsers.map((b) => json(b.state))).toEqual(Array(3).fill(before));
    expect(store.get(code)!.away).toEqual([]);

    await playRandom(browsers, 30, "after the restart");
    expect(browsers.map((b) => json(b.state))).toEqual(Array(3).fill(json(ana!.state)));
  });

  it("ends the game for everyone when the copies differ", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 10);
    await restart(browsers);
    const closed = new Promise<{ message: string }>((resolve) => ana!.socket.once("room:closed", resolve));

    expect((await ana!.socket.emitWithAck("room:restore", backupOf(ana!))).ok).toBe(true);
    const forged = backupOf(ben!);
    forged.game.moves = forged.game.moves.map((move, i) => (i === 0 ? { ...move, random: move.random + 1 } : move));
    expect(await ben!.socket.emitWithAck("room:restore", forged)).toMatchObject({ ok: false, error: { code: "moves-differ" } });
    expect((await closed).message).toMatch(/differ/);
    expect(store.size).toBe(0);
    // Ana is no longer in a room: she can make a new one.
    expect((await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "private" })).ok).toBe(true);
  });
});

describe("after a server restart, with the rooms saved", () => {
  let storage: MemoryStorage;
  const saving = () => ({ saved: new SavedRooms(storage) });

  async function restart(browsers: Browser[], options: ConnectionOptions = {}): Promise<void> {
    server.stop();
    await until(() => browsers.every((b) => !b.socket.connected), "the browsers to see the server gone");
    await startServer(server.address, { emptyRoomMs: 5000, ...options }, saving());
    for (const browser of browsers) await reconnected(browser);
  }

  /** Comes back as the page does: with its token, and how many moves it has. */
  async function rejoin(browser: Browser): Promise<void> {
    const reply = await browser.socket.emitWithAck("room:rejoin", { code: browser.room!.code, token: browser.token, moves: browser.moves.length });
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(browser, reply);
  }

  beforeEach(async () => {
    storage = new MemoryStorage();
    server.stop();
    // The old server closes a room nobody is in, and its rows with it: only a test that waits for that has it soon.
    await startServer(undefined, { emptyRoomMs: 5000 }, saving());
  });

  it("a waiting room is still there: its players come back, others join, and the game starts", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await ana!.socket.emitWithAck("room:settings", { settings: { startingCash: 2000 } });
    await ana!.socket.emitWithAck("chat:send", { text: "hello" });
    await restart(browsers);
    await rejoin(ana!);
    await rejoin(ben!);
    expect(ben!.room).toMatchObject({ code: ana!.room!.code, hostId: ana!.seatId, away: [], started: false, settings: { startingCash: 2000 } });
    await until(() => ben!.chat.length === 1, "the message from before");
    // Long after a lost seat would be given up, both still have theirs.
    await new Promise((r) => setTimeout(r, GRACE_MS * 1.5));
    expect(store.get(ana!.room!.code)!.seats).toHaveLength(2);
    await startGame(browsers);
    await playRandom(browsers, 10);
    expect(json(ben!.state)).toBe(json(ana!.state));
  });

  it("a game goes on from its last move, twice over, without a browser's copy", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 30);
    for (const when of ["after the first restart", "after the second"]) {
      const before = json(ana!.state);
      await restart(browsers);
      await rejoin(ben!);
      await rejoin(ana!);
      expect([json(ana!.state), json(ben!.state)]).toEqual([before, before]);
      await playRandom(browsers, 20, when);
      expect(json(ben!.state)).toBe(json(ana!.state));
    }
  });

  it("the turn clock waits for the first player back, then removes one who stays away", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await restart(browsers, { clockTimes: { returnMs: 150 } });
    await new Promise((r) => setTimeout(r, 400));
    expect(store.game(ana!.room!.code)!.moves).toEqual([]);
    // It is Ana's turn, and only Ben comes back.
    await rejoin(ben!);
    await until(() => ben!.moves.length > 0, "the server to remove Ana");
    expect(ben!.moves[0]!.action).toEqual({ type: "removePlayer", playerId: ana!.seatId, reason: "disconnected" });
  });

  it("seats and rooms nobody comes back to are given up, and nothing of them stays", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    const playing = await room("Cy", "Di");
    await startGame(playing);
    const [waiting, started] = [ana!.room!.code, playing[0]!.room!.code];
    await restart([ana!, ben!, ...playing], { restartGraceMs: 300, emptyRoomMs: EMPTY_MS });
    expect(store.size).toBe(2);
    await rejoin(ben!);
    // The host's seat goes to Ben, who came back; not before the longer wait after a restart.
    await new Promise((r) => setTimeout(r, GRACE_MS));
    expect(store.get(waiting)!.hostId).toBe(ana!.seatId);
    await until(() => store.get(waiting)!.hostId === ben!.seatId, "Ana's seat to be given up");
    await until(() => store.get(started) === undefined, "the empty game to close");
    expect(await ben!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    expect([...storage.texts.keys()]).toEqual([]);
  });

  it("a browser with moves the server lost gives them back", async () => {
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 10);
    storage.broken = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await playRandom(browsers, 10, "while nothing is saved");
    storage.broken = false;
    const before = json(ana!.state);
    await restart(browsers);
    const refused = { code: ana!.room!.code, token: ana!.token, moves: ana!.moves.length };
    expect(await ana!.socket.emitWithAck("room:rejoin", refused)).toMatchObject({ ok: false, error: { code: "not-found" } });
    const reply = await ana!.socket.emitWithAck("room:restore", backupOf(ana!));
    if (!reply.ok) throw new Error(reply.error.message);
    adopt(ana!, reply);
    await rejoin(ben!);
    expect([json(ana!.state), json(ben!.state)]).toEqual([before, before]);
    vi.restoreAllMocks();
  });
});

describe("a game over sockets", () => {
  it("starts with the settings the host chose, which everyone saw first", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    const change = { startingCash: 2000, auctions: false, holidayPot: true };
    expect(await ben!.socket.emitWithAck("room:settings", { settings: { auctions: false } })).toMatchObject({
      ok: false,
      error: { code: "not-host" },
    });
    expect(await ana!.socket.emitWithAck("room:settings", { settings: { startingCash: 1e9 } })).toMatchObject({
      ok: false,
      error: { code: "bad-settings" },
    });
    expect(await ana!.socket.emitWithAck("room:settings", { settings: { ...change, maxPlayers: 3 } })).toEqual({ ok: true });
    await until(() => browsers.every((b) => b.room?.settings.holidayPot && b.room.maxPlayers === 3), "everyone to see the settings");
    expect(cy!.room!.settings).toMatchObject(change);

    await startGame(browsers);
    for (const b of browsers) {
      expect(b.state!.settings).toEqual({ ...DEFAULT_SETTINGS, ...change, maxPlayers: 3 });
      expect(b.state!.players.map((p) => p.cash)).toEqual([2000, 2000, 2000]);
    }
  });

  it("starts the same game in every browser, and nobody can join after that", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben] = browsers;
    expect(await ben!.socket.emitWithAck("game:start")).toMatchObject({ ok: false, error: { code: "not-host" } });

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

    // Ben pretends to be Ana, whose turn it is: it is still Ben's move, so it is refused, and sent to nobody.
    const pretended = await ben!.socket.emitWithAck("game:move", { action: { type: "roll" }, playerId: ana!.seatId } as never);
    expect(pretended).toEqual({ ok: false, error: { code: "against-rules", message: "It's Ana's turn" } });
    // Ana's own move is hers, whoever she says she is.
    expect(await ana!.socket.emitWithAck("game:move", { action: { type: "roll" }, playerId: ben!.seatId } as never)).toEqual({ ok: true, seq: 1 });
    await until(() => browsers.every((b) => b.moves.length === 1), "the move");
    expect(ben!.moves[0]!.playerId).toBe(ana!.seatId);
    expect(browsers.map((b) => b.refused)).toEqual([[], []]);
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
    // The server's random values (so the dice) come from a seed here: with truly random ones, now and
    // then the game ended before 300 moves and the test failed for no fault (seen once in CI).
    let dice = seedRng("socket dice");
    server.stop();
    await startServer(undefined, {}, {
      makeRandom: () => {
        const [value, next] = nextFloat(dice);
        dice = next;
        return Math.floor(value * MOVE_RANDOM_LIMIT);
      },
    });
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
    let closed = 0;
    let auctions = 0;
    for (let i = 0; i < 400; i++) {
      const state = browsers[0]!.state!;
      if (state.status === "finished") break;
      if (state.turn.stage.type === "auction") auctions++;

      if (i % 25 === 0) {
        // Now and then someone acts out of turn: it is refused, and nobody is sent it.
        const idle = browsers.find((b) => b.seatId !== state.players[state.currentPlayerIndex]!.id)!;
        expect(await trySend(idle, browsers, { type: "roll" })).toBeNull();
        wrong++;
        continue;
      }

      const step = randomStep(state, random, true);
      if (!step) break;
      if (step.action.type === "closeAuction") {
        await serverCloses(browsers);
        closed++;
        continue;
      }
      // The random players sometimes try what the rules refuse (an offer to themselves): so must the server, and nothing else.
      const seq = await trySend(bySeat.get(step.playerId)!, browsers, step.action);
      // Judged on the game as it was when the move arrived: the server may have closed an auction meanwhile.
      const refusal = actionRejection(seq === null ? browsers[0]!.state! : browsers[0]!.before.get(seq)!, step.playerId, step.action);
      expect(seq === null, `${JSON.stringify(step.action)}: ${refusal?.reason}`).toBe(refusal !== null);
      expect(browsers.map((b) => json(b.state)), `after move ${seq}`).toEqual(Array(3).fill(json(browsers[0]!.state)));
    }

    // Every browser received the same moves, numbered 1, 2, 3, … with no gaps.
    const seqs = browsers[0]!.moves.map((m) => m.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
    for (const b of browsers) expect(b.moves).toEqual(browsers[0]!.moves);
    expect(browsers.map((b) => b.refused)).toEqual([[], [], []]);
    expect(seqs.length).toBeGreaterThan(300);
    expect(wrong).toBeGreaterThan(5);
    // Any auction was closed by the server (some before a player would have), in order with everyone else's moves.
    const serverClosed = browsers[0]!.moves.filter((m) => m.playerId === SERVER_ID && m.action.type === "closeAuction").length;
    expect(serverClosed).toBeGreaterThanOrEqual(closed);
    if (auctions > 0) expect(serverClosed).toBeGreaterThan(0);
    // The moves exercised dice: the random values reached the engine.
    expect(browsers[0]!.state!.turn.number).toBeGreaterThan(20);
  }, 30_000);
});

describe("chat", () => {
  const say = async (from: Browser, text: unknown) => from.socket.emitWithAck("chat:send", { text } as never);

  it("reaches everyone in the room, sender included, before and during the game, with the sender from the connection", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    expect(await say(ben!, "  hello   there ")).toEqual({ ok: true });
    await until(() => browsers.every((b) => b.chat.length === 1), "the message to reach everyone");
    expect(cy!.chat[0]).toMatchObject({ id: 1, from: ben!.seatId, name: "Ben", text: "hello there" });

    await startGame(browsers);
    // A name or sender in the message is ignored.
    await ana!.socket.emitWithAck("chat:send", { text: "gl", from: ben!.seatId, name: "Ben" } as never);
    await until(() => browsers.every((b) => b.chat.length === 2), "the second message");
    expect(ben!.chat[1]).toMatchObject({ id: 2, from: ana!.seatId, name: "Ana", text: "gl" });
  });

  it("is cleaned and limited: only text, not empty, at most MAX_CHAT_LENGTH characters", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    for (const text of ["", "   ", "\n\t ", 5, null, undefined, { a: 1 }, ["x"], "x".repeat(MAX_CHAT_LENGTH + 1), "y".repeat(5000)]) {
      expect(await say(ana!, text)).toMatchObject({ ok: false, error: { code: "bad-message" } });
    }
    expect(await ana!.socket.emitWithAck("chat:send", undefined as never)).toMatchObject({ ok: false, error: { code: "bad-message" } });
    expect(await say(ana!, "x".repeat(MAX_CHAT_LENGTH))).toEqual({ ok: true });
    expect(await say(ana!, "line one\nline two\u0000")).toEqual({ ok: true });
    await until(() => ben!.chat.length === 2, "the two good messages");
    expect(ben!.chat[1]!.text).toBe("line one line two");
  });

  it("is for players: a watcher reads it, the history comes to a player who comes back or arrives later, and a stranger can't send", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    await say(ana!, "one");
    await say(ben!, "two");
    await until(() => ana!.chat.length === 2, "both messages");

    const watcher = await openBrowser();
    const watching = await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    expect(watching.ok).toBe(true);
    await until(() => watcher.chat.length === 2, "the history to reach the watcher");
    expect(await say(watcher, "hi")).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    await say(ana!, "three");
    await until(() => watcher.chat.length === 3, "the new message to reach the watcher");

    ben!.socket.disconnect();
    await until(() => ana!.room?.away.includes(ben!.seatId) === true, "Ben to be away");
    const back = await openBrowser();
    const reply = await back.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ben!.token });
    expect(reply.ok).toBe(true);
    await until(() => back.chat.length === 3, "the history to reach Ben");
    expect(back.chat.map((m) => m.text)).toEqual(["one", "two", "three"]);

    const stranger = await openBrowser();
    expect(await say(stranger, "hi")).toMatchObject({ ok: false, error: { code: "not-in-room" } });
  });

  it("keeps only the latest CHAT_HISTORY messages for those who arrive, with ids that go on", async () => {
    const [ana] = await room("Ana", "Ben");
    for (let i = 1; i <= CHAT_HISTORY + 5; i++) await say(ana!, `m${i}`);
    await until(() => ana!.chat.length === CHAT_HISTORY + 5, "all the messages");
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    await until(() => watcher.chat.length === CHAT_HISTORY, "the history");
    expect(watcher.chat[0]).toMatchObject({ id: 6, text: "m6" });
    expect(watcher.chat.at(-1)).toMatchObject({ id: CHAT_HISTORY + 5 });
  });
});

describe("voice messages", () => {
  const clip = (extra = 20) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(extra, 7)]);
  const speak = (from: Browser, audio: unknown, mime: unknown = "audio/webm;codecs=opus", ms: unknown = 1500) =>
    from.socket.emitWithAck("chat:voice", { audio, mime, ms } as never);

  it("reaches everyone in the room with its sound, and the sender is from the connection", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    const audio = clip(300);
    expect(await speak(ben!, audio)).toEqual({ ok: true });
    await until(() => browsers.every((b) => b.chat.length === 1), "the voice message to reach everyone");
    const heard = cy!.chat[0]!;
    expect(heard).toMatchObject({ from: ben!.seatId, name: "Ben", text: "", voice: { mime: "audio/webm", ms: 1500 } });
    expect(Buffer.compare(Buffer.from(heard.voice!.audio as Uint8Array), audio)).toBe(0);
    expect(ana!.chat[0]!.id).toBe(1);
  });

  it("refuses what isn't a recording, and a watcher or stranger can't send one", async () => {
    const [ana] = await room("Ana", "Ben");
    for (const [audio, mime, ms] of [
      ["text", "audio/webm", 100],
      [clip(), "text/html", 100],
      [Buffer.from("not audio at all"), "audio/webm", 100],
      [clip(), "audio/webm", 99_999],
      [Buffer.alloc(MAX_VOICE_BYTES + 1), "audio/webm", 100],
    ] as const) {
      expect(await speak(ana!, audio, mime, ms)).toMatchObject({ ok: false, error: { code: "bad-message" } });
    }
    expect(await ana!.socket.emitWithAck("chat:voice", undefined as never)).toMatchObject({ ok: false, error: { code: "bad-message" } });
    const stranger = await openBrowser();
    expect(await speak(stranger, clip())).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    expect(await speak(watcher, clip())).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    expect(ana!.chat).toEqual([]);
  });

  it("gives newcomers the sound of only the latest VOICE_HISTORY voice messages", async () => {
    const [ana] = await room("Ana", "Ben");
    for (let i = 1; i <= VOICE_HISTORY + 2; i++) await speak(ana!, clip(i));
    await ana!.socket.emitWithAck("chat:send", { text: "and text" });
    await until(() => ana!.chat.length === VOICE_HISTORY + 3, "all the messages");
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    await until(() => watcher.chat.length === VOICE_HISTORY + 3, "the history");
    const sounds = watcher.chat.map((m) => (m.voice ? m.voice.audio !== null : null));
    expect(sounds.slice(0, 2)).toEqual([false, false]);
    expect(sounds.slice(2, -1).every((x) => x === true)).toBe(true);
    expect(sounds.at(-1)).toBeNull();
    // Those who were there heard them all.
    expect(ana!.chat.every((m) => !m.voice || m.voice.audio !== null)).toBe(true);
  });
});

describe("live chat over sockets", () => {
  const RELAY = [{ urls: ["turn:relay.example:3478"], username: "u", credential: "p" }];
  const offer: CallSignal = { description: { type: "offer", sdp: "v=0" } };
  /** What each browser hears of the call. */
  function listen(browser: Browser) {
    const heard = { members: [] as CallMember[], signals: [] as Array<{ from: number; signal: CallSignal }> };
    browser.socket.on("call:members", (members) => void (heard.members = members));
    browser.socket.on("call:signal", (message) => void heard.signals.push(message));
    return heard;
  }
  const join = async (browser: Browser, muted = false) => {
    const reply = await browser.socket.emitWithAck("call:join", { muted });
    if (!reply.ok) throw new Error(reply.error.message);
    return reply;
  };
  const names = (heard: { members: CallMember[] }) => heard.members.map((m) => m.name);

  it("tells the room who is in it, muted or not, and someone who arrives later", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    const heard = listen(ben!);
    const first = await join(ana!);
    await until(() => heard.members.length === 1, "Ana in the call");
    expect(heard.members).toEqual([{ id: ana!.seatId, name: "Ana", session: first.session, muted: false }]);
    ana!.socket.emit("call:mute", { muted: true });
    await until(() => heard.members[0]!.muted, "Ana muted");
    const watcher = await openBrowser();
    const seen = listen(watcher);
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    await until(() => seen.members.length === 1, "the watcher to see the call");
    const second = await join(ben!, true);
    expect(second.session).toBeGreaterThan(first.session);
    await until(() => heard.members.length === 2, "both");
    expect(heard.members[1]).toMatchObject({ name: "Ben", muted: true });
  });

  it("takes out who leaves the call, the room or the connection", async () => {
    const browsers = await room("Ana", "Ben", "Cy", "Dee");
    const [ana, ben, cy, dee] = browsers;
    // In a game a lost player's seat is kept, so only the call can let them go.
    await startGame(browsers);
    const heard = listen(ana!);
    for (const browser of browsers) await join(browser);
    await until(() => heard.members.length === 4, "everyone");
    ben!.socket.emit("call:leave");
    await until(() => names(heard).join() === "Ana,Cy,Dee", "Ben out");
    await cy!.socket.emitWithAck("room:leave");
    await until(() => names(heard).join() === "Ana,Dee", "Cy out");
    dropLine(dee!.socket);
    await until(() => names(heard).join() === "Ana", "Dee out");
  });

  it("a seat opened in another tab leaves the call, and joining again is a new session", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    const heard = listen(ben!);
    const first = await join(ana!);
    const again = await join(ana!);
    expect(again.session).not.toBe(first.session);
    await until(() => heard.members[0]?.session === again.session, "the new session");
    expect(heard.members).toHaveLength(1);
    const tab = await openBrowser();
    await tab.socket.emitWithAck("room:rejoin", { code: ana!.room!.code, token: ana!.token });
    await until(() => heard.members.length === 0, "Ana out of the call");
  });

  it("passes a signal only to the one it is for, from who sent it, in the same call", async () => {
    const [ana, ben, cy] = await room("Ana", "Ben", "Cy");
    const [toAna, toBen, toCy] = [listen(ana!), listen(ben!), listen(cy!)];
    const [a, b] = [await join(ana!), await join(ben!)];
    ben!.socket.emit("call:signal", { to: a.session, signal: { ...offer, junk: "x" } as CallSignal });
    // Cy isn't in the call; Dee is in another room's.
    cy!.socket.emit("call:signal", { to: a.session, signal: offer });
    const [dee] = await room("Dee", "Eli");
    await join(dee!);
    dee!.socket.emit("call:signal", { to: a.session, signal: offer });
    ana!.socket.emit("call:signal", { to: a.session, signal: offer });
    for (const wrong of [{}, { description: { type: "rollback", sdp: "" } }, { candidates: [] }, { candidates: [{ candidate: 5 }] }, { description: { type: "offer", sdp: "x".repeat(20_000) } }]) {
      ben!.socket.emit("call:signal", { to: a.session, signal: wrong as never });
    }
    const candidates = [{ candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 }];
    ben!.socket.emit("call:signal", { to: a.session, signal: { candidates } });
    await until(() => toAna.signals.length >= 2, "Ben's signals");
    for (const one of [cy!, dee!, ana!]) await one.socket.emitWithAck("rooms:list");
    expect(toAna.signals).toEqual([{ from: b.session, signal: offer }, { from: b.session, signal: { candidates } }]);
    expect([toBen.signals, toCy.signals]).toEqual([[], []]);
  });

  it("is for players only", async () => {
    const [ana] = await room("Ana", "Ben");
    const heard = listen(ana!);
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    for (const outsider of [watcher, await openBrowser()]) {
      expect(await outsider.socket.emitWithAck("call:join", { muted: false })).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    }
    expect(heard.members).toEqual([]);
  });

  it("in a public room goes only through the relay, and without one there is no live chat", async () => {
    const open = async () => {
      const browser = await openBrowser();
      const made = await browser.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "public" });
      expect(made.ok).toBe(true);
      return browser;
    };
    expect(await (await open()).socket.emitWithAck("call:join", { muted: false })).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    server.stop();
    await startServer(undefined, { relay: async () => RELAY });
    expect(await join(await open())).toMatchObject({ relayOnly: true, iceServers: RELAY });
    const [ben] = await room("Ben", "Cy");
    expect(await join(ben!)).toMatchObject({ relayOnly: false, iceServers: RELAY });
    server.stop();
    await startServer(undefined, { relay: async () => null });
    const [dee] = await room("Dee", "Eli");
    const direct = await join(dee!);
    expect(direct.relayOnly).toBe(false);
    expect(direct.iceServers.every((s) => !s.credential && s.urls.every((u) => u.startsWith("stun:")))).toBe(true);
  });

  it("doesn't let in a player who left while the relay was asked for", async () => {
    let give = (_: null) => {};
    server.stop();
    await startServer(undefined, { relay: () => new Promise((done) => (give = done)) });
    const [ana, ben] = await room("Ana", "Ben");
    const heard = listen(ana!);
    const joining = ben!.socket.emitWithAck("call:join", { muted: false });
    await ben!.socket.emitWithAck("room:leave");
    give(null);
    expect(await joining).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    expect(heard.members).toEqual([]);
  });
});

describe("reports over sockets", () => {
  let sent: Report[];
  let arrives: boolean;
  const reporting = (options: ConnectionOptions = {}) =>
    startServer(undefined, { rateLimits: false, sendReport: async (one: Report) => (sent.push(one), arrives), ...options });
  beforeEach(() => {
    sent = [];
    arrives = true;
  });
  const say = (browser: Browser, text: string) => browser.socket.emitWithAck("chat:send", { text });
  const report = (browser: Browser, playerId: string, messageId?: number, reason = "hate") =>
    browser.socket.emitWithAck("chat:report", { playerId, messageId, reason } as never);
  const code = (reply: Awaited<ReturnType<typeof report>>) => (reply.ok ? "ok" : reply.error.code);

  it("passes on who, why and only that player's latest messages, as the server has them, and tells nobody in the room", async () => {
    reporting();
    const [ana, ben] = await room("Ana", "Ben");
    await say(ben!, "the first");
    await say(ana!, "Ana's own words");
    for (let i = 1; i <= 12; i++) await say(ben!, `line ${i}`);
    const events: string[] = [];
    for (const event of ["chat:message", "room:updated"] as const) ben!.socket.on(event, () => void events.push(event));
    expect(await report(ana!, ben!.seatId, 1)).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ reason: "hate", name: "Ben", by: "Ana", room: { code: ana!.room!.code, visibility: "private", started: false } });
    expect(sent[0]!.messages.map((m) => m.text)).toEqual(["the first", ...Array.from({ length: 9 }, (_, i) => `line ${i + 4}`)]);
    expect(sent[0]!.about?.text).toBe("the first");
    await report(ana!, ben!.seatId);
    expect(sent[1]!.messages.map((m) => m.text)).toEqual(Array.from({ length: 10 }, (_, i) => `line ${i + 3}`));
    expect(sent[1]!.about).toBeUndefined();
    expect(events).toEqual([]);
  });

  it("another player's message is never sent as theirs", async () => {
    reporting();
    const [ana, ben] = await room("Ana", "Ben");
    await say(ana!, "Ana's own words");
    await report(ana!, ben!.seatId, 1);
    expect(sent[0]).toMatchObject({ messages: [], about: undefined });
  });

  it("a watcher can report too, and someone who wrote and left can be reported", async () => {
    reporting();
    const [ana, ben] = await room("Ana", "Ben");
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    await say(ben!, "bye");
    await ben!.socket.emitWithAck("room:leave");
    expect(code(await report(watcher, ben!.seatId, 1))).toBe("ok");
    expect(sent[0]).toMatchObject({ name: "Ben", by: null });
  });

  it("refuses a stranger, oneself, a bot, someone not here, and a reason that isn't one", async () => {
    reporting();
    const browsers = await room("Ana", "Ben");
    const [ana, ben] = browsers;
    const other = await openBrowser();
    expect(code(await report(other, ben!.seatId))).toBe("not-in-room");
    expect(code(await report(ana!, ana!.seatId))).toBe("not-allowed");
    expect(code(await report(ana!, "nobody"))).toBe("bad-message");
    for (const reason of ["", "toString", "rude"]) expect(code(await report(ana!, ben!.seatId, undefined, reason))).toBe("bad-message");
    await ben!.socket.emitWithAck("room:leave");
    await ana!.socket.emitWithAck("room:addBot");
    await until(() => ana!.room!.seats.some((seat) => seat.bot), "the bot");
    expect(code(await report(ana!, ana!.room!.seats.find((seat) => seat.bot)!.id))).toBe("not-allowed");
    expect(sent).toEqual([]);
  });

  it("says so when the report didn't arrive, or can't be sent at all", async () => {
    reporting();
    let [ana, ben] = await room("Ana", "Ben");
    arrives = false;
    expect(code(await report(ana!, ben!.seatId))).toBe("server-busy");
    startServer();
    [ana, ben] = await room("Ana", "Ben");
    expect(code(await report(ana!, ben!.seatId))).toBe("server-busy");
  });

  describe("from someone who keeps reconnecting", () => {
    const HERE = "203.0.113.7";
    /** Reports as a watcher on a new connection each time. */
    async function watcherReports(code: string, playerId: string, reason: string, from = HERE) {
      const watcher = await openBrowser(undefined, from);
      await watcher.socket.emitWithAck("room:watch", { code });
      const reply = await report(watcher, playerId, undefined, reason);
      watcher.socket.disconnect();
      return reply;
    }

    it("the same report is sent once, and said to have arrived", async () => {
      reporting({ rateLimits: true });
      const [ana, ben] = await room("Ana", "Ben");
      for (let i = 0; i < 30; i++) expect(await watcherReports(ana!.room!.code, ben!.seatId, "child")).toEqual({ ok: true });
      expect(sent).toHaveLength(1);
    });

    it("different ones are limited over all connections of the address; others can still report", async () => {
      reporting({ rateLimits: true });
      const [ana, ben, cat] = await room("Ana", "Ben", "Cat");
      const answers = [];
      for (const target of [ana!, ben!, cat!]) {
        for (const reason of Object.keys(REPORT_REASONS)) answers.push(code(await watcherReports(ana!.room!.code, target.seatId, reason)));
      }
      expect(answers.slice(0, REPORTS.burst)).toEqual(Array(REPORTS.burst).fill("ok"));
      expect(new Set(answers.slice(REPORTS.burst))).toEqual(new Set(["too-fast"]));
      expect(sent).toHaveLength(REPORTS.burst);
      expect(code(await watcherReports(ana!.room!.code, cat!.seatId, "child", "198.51.100.9"))).toBe("ok");
      expect(code(await report(ana!, ben!.seatId))).toBe("ok");
    });
  });

  describe("from two people on one network", () => {
    const HOME = "203.0.113.7";
    /** Ana and Cat are on the same network, Ben isn't. */
    async function table() {
      const ana = await openBrowser(undefined, HOME);
      const made = await ana.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "public" });
      if (!made.ok) throw new Error(made.error.message);
      const join = async (name: string, from: string) => {
        const browser = await openBrowser(undefined, from);
        const reply = await browser.socket.emitWithAck("room:join", { code: made.room.code, name });
        if (!reply.ok) throw new Error(reply.error.message);
        return { browser, id: reply.seatId };
      };
      const ben = await join("Ben", "198.51.100.1");
      const cat = await join("Cat", HOME);
      return { code: made.room.code, ana, ben: ben.browser, benId: ben.id, cat: cat.browser };
    }
    const watch = async (room: string, from: string) => {
      const watcher = await openBrowser(undefined, from);
      await watcher.socket.emitWithAck("room:watch", { code: room });
      return watcher;
    };

    it("a watcher who reports all they can doesn't keep a player's report out", async () => {
      reporting({ rateLimits: true });
      const { code: room, ana, benId } = await table();
      const reasons = Object.keys(REPORT_REASONS);
      const answers = [];
      for (let i = 0; i <= REPORTS.burst; i++) answers.push(code(await report(await watch(room, HOME), benId, undefined, reasons[i % reasons.length])));
      expect(answers.at(-1)).toBe(reasons.length > REPORTS.burst ? "too-fast" : "ok");
      expect(code(await report(ana, benId, undefined, "child"))).toBe("ok");
      expect(sent.at(-1)).toMatchObject({ by: "Ana", reason: "child" });
    });

    it("reports that didn't arrive aren't counted", async () => {
      reporting({ rateLimits: true });
      const { ana, cat, benId } = await table();
      arrives = false;
      for (const browser of [ana, ana, ana, cat, cat]) expect(code(await report(browser, benId, undefined, "child"))).toBe("server-busy");
      arrives = true;
      expect(code(await report(cat, benId, undefined, "child"))).toBe("ok");
    });

    it("the same report from each of them is sent, and from watchers elsewhere", async () => {
      reporting();
      const { code: room, ana, cat, benId } = await table();
      for (const browser of [ana, cat, await watch(room, HOME), await watch(room, "192.0.2.5")]) expect(code(await report(browser, benId, undefined, "child"))).toBe("ok");
      expect(sent.map((one) => one.by)).toEqual(["Ana", "Cat", null, null]);
    });
  });

  it("a report is new when another person makes it, or the player has written more; one that didn't arrive can be tried again", async () => {
    reporting();
    const [ana, ben, cat] = await room("Ana", "Ben", "Cat");
    arrives = false;
    expect(code(await report(ana!, ben!.seatId))).toBe("server-busy");
    arrives = true;
    sent = [];
    expect(code(await report(ana!, ben!.seatId))).toBe("ok");
    expect(code(await report(ana!, ben!.seatId))).toBe("ok");
    expect(sent.map((one) => one.by)).toEqual(["Ana"]);
    expect(code(await report(cat!, ben!.seatId))).toBe("ok");
    await say(ben!, "and more");
    expect(code(await report(ana!, ben!.seatId))).toBe("ok");
    expect(sent.map((one) => [one.by, one.messages.length])).toEqual([["Ana", 0], ["Cat", 0], ["Ana", 1]]);
  });

  it("one connection can't send many", async () => {
    reporting({ rateLimits: true });
    const [ana, ben] = await room("Ana", "Ben");
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push(code(await report(ana!, ben!.seatId)));
    expect(codes).toEqual(["ok", "ok", "ok", "too-fast"]);
  });
});

describe("safety: messages of the wrong shape, size or speed", () => {
  const EVENTS = [
    "ping", "room:create", "room:join", "room:watch", "room:rejoin", "room:restore", "clock:extend", "room:leave",
    "rooms:list", "game:start", "game:move", "offer:looking", "chat:send", "chat:voice", "call:join", "call:leave", "call:mute", "call:signal", "made:up", "__proto__", "constructor", "",
  ];
  const huge = "x".repeat(300_000);
  const nested = (n: number) => {
    let value: unknown = "end";
    for (let i = 0; i < n; i++) value = { a: [value] };
    return value;
  };
  const GARBAGE: unknown[] = [
    undefined, null, 0, -1, 1e308, true, "", "text", huge, [], [1, 2], {}, { text: 5 }, { name: 5, code: {} }, { code: [], name: [] },
    { action: null }, { action: "roll" }, { action: { type: 5 } }, { action: { type: "build", tileIndex: "x" } }, { settings: 5 },
    { room: null, game: [] }, { text: huge }, { code: huge, name: huge }, { name: "\u0000\u202e", code: "\ud800", maxPlayers: 1e9, visibility: "x" },
    { __proto__: { admin: true }, text: "x" }, JSON.parse('{"__proto__":{"a":1},"constructor":{"prototype":{"b":2}}}'), nested(200),
    Buffer.from("binary"), new Uint8Array(10), { audio: "text", mime: {}, ms: [] },
  ];
  const emit = (socket: ClientSocket, ...args: unknown[]) => (socket as unknown as { emit: (...a: unknown[]) => void }).emit(...args);

  /** Sends every kind of garbage to every message, from a connection with a seat, one watching, and a stranger. */
  async function throwGarbage(connections: Browser[]): Promise<unknown[]> {
    const replies: unknown[] = [];
    for (const { socket } of connections) {
      for (const event of EVENTS) {
        for (const garbage of GARBAGE) {
          emit(socket, event, garbage, (reply: unknown) => replies.push(reply));
          emit(socket, event, garbage);
          emit(socket, event, (reply: unknown) => replies.push(reply));
        }
      }
      // Messages are handled in the order they were sent, so once this is answered, all before it have been.
      await socket.emitWithAck("rooms:list");
    }
    return replies;
  }

  it("a program sending anything to every message gets refusals, never a crash or a changed game", async () => {
    const [ana, ben] = await room("Ana", "Ben");
    await startGame([ana!, ben!]);
    const watcher = await openBrowser();
    await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    const stranger = await openBrowser();
    const before = json(ana!.state);
    const movesBefore = ana!.moves.length;

    const replies = await throwGarbage([watcher, stranger]);
    expect(replies.length).toBeGreaterThan(100);
    for (const reply of replies) {
      expect(reply).toMatchObject({ ok: expect.any(Boolean) });
      // "server-error" means something the server didn't expect went wrong.
      expect((reply as { error?: { code: string } }).error?.code).not.toBe("server-error");
    }
    // Nothing reached the game or the room.
    expect(json(ana!.state)).toBe(before);
    expect(ana!.moves.length).toBe(movesBefore);
    expect(ana!.chat).toEqual([]);
    expect(store.get(ana!.room!.code)!.seats).toHaveLength(2);
    // The server still works, for the players and for a newcomer.
    await send(ana!, [ana!, ben!], { type: "roll" });
    expect(await ben!.socket.emitWithAck("chat:send", { text: "still here" })).toEqual({ ok: true });
    expect((await openBrowser()).socket.connected).toBe(true);
  }, 60_000);

  it("a seated player can't do worse: garbage from a seat changes no game either, and leaves their seat", async () => {
    const [ana, ben, cy] = await room("Ana", "Ben", "Cy");
    await startGame([ana!, ben!, cy!]);
    const before = json(ana!.state);
    // Cy sends garbage to everything but the messages that would take Cy out of the room.
    const events = EVENTS.filter((e) => e !== "room:leave");
    const replies: unknown[] = [];
    for (const event of events) {
      for (const garbage of GARBAGE) {
        if (event === "game:move" && (garbage as { action?: { type?: unknown } } | null)?.action === undefined) {
          // A message with no action: refused like any other.
        }
        emit(cy!.socket, event, garbage, (reply: unknown) => replies.push(reply));
      }
    }
    await cy!.socket.emitWithAck("rooms:list");
    for (const reply of replies) expect((reply as { error?: { code: string } }).error?.code).not.toBe("server-error");
    // A move that is well formed but isn't allowed is refused like the rest.
    await until(() => ana!.moves.length === cy!.moves.length, "everyone to be level");
    expect(json(ana!.state)).toBe(before);
    expect(json(cy!.state)).toBe(before);
    expect(store.get(ana!.room!.code)!.seats).toHaveLength(3);
  }, 60_000);

  it("refuses messages that come too fast, then lets them through again; the game is not touched", async () => {
    server.stop();
    await startServer(undefined, { rateLimits: true });
    const [ana, ben] = await room("Ana", "Ben");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => ana!.socket.emitWithAck("chat:send", { text: `m${i}` })));
    const refused = results.filter((r) => !r.ok);
    expect(results.filter((r) => r.ok).length).toBe(5);
    expect(refused.length).toBe(7);
    expect(refused[0]).toMatchObject({ error: { code: "too-fast" } });
    await until(() => ben!.chat.length === 5, "the five messages that were allowed");
    // Ben has his own count: a connection never uses up another's.
    expect(await ben!.socket.emitWithAck("chat:send", { text: "hi" })).toEqual({ ok: true });
  });

  it("every message the server answers can be told by its first letters, or it would never be read", () => {
    const socket = new Hub().open({ send: () => {}, close: () => {} }, DEV_VERSION);
    const names: string[] = [];
    socket.on = (event) => void names.push(event);
    const hub = { admit: () => {}, onConnection: (connected: (one: typeof socket) => void) => connected(socket), to: () => socket, members: () => [] };
    handleConnections(hub as unknown as Hub, new RoomStore());
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) expect(eventIn(encodeMessage(name, []))).toBe(name);
  });

  it("refuses a message that is too big for its kind", async () => {
    server.stop();
    await startServer(undefined, { rateLimits: true });
    const [ana] = await room("Ana", "Ben");
    expect(await ana!.socket.emitWithAck("chat:send", { text: "x".repeat(10_000) })).toMatchObject({ ok: false, error: { code: "bad-message" } });
    expect(await ana!.socket.emitWithAck("game:move", { action: { type: "roll" }, junk: "y".repeat(10_000) } as never)).toMatchObject({
      ok: false,
      error: { code: "bad-message" },
    });
  });

  it("disconnects a connection that keeps flooding after being refused", async () => {
    server.stop();
    await startServer(undefined, { rateLimits: true });
    const flood = await openBrowser();
    for (let i = 0; i < 400; i++) flood.socket.emit("chat:send", { text: "x" }, () => {});
    await until(() => !flood.socket.connected, "the flooding connection to be dropped");
    // Others are not affected.
    expect((await openBrowser()).socket.connected).toBe(true);
  });

  it("a player can't flood voice messages either", async () => {
    server.stop();
    await startServer(undefined, { rateLimits: true });
    const [ana, ben] = await room("Ana", "Ben");
    const audio = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(50)]);
    const results = await Promise.all(Array.from({ length: 6 }, () => ana!.socket.emitWithAck("chat:voice", { audio, mime: "audio/webm", ms: 500 })));
    expect(results.filter((r) => r.ok).length).toBe(2);
    await until(() => ben!.chat.length === 2, "the two that were allowed");
  });
});

describe("safety: faked moves from the browser's dev tools", () => {
  it("moves a player isn't allowed to make change no one's game, whoever they say they are", async () => {
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 12);
    // Anyone may bid in an auction, so wait for it to end; the faker is a player whose turn it isn't.
    await serverCloses(browsers);
    const turnOf = ana!.state!.players[ana!.state!.currentPlayerIndex]!.id;
    const cy = browsers.find((b) => b.seatId !== turnOf)!;
    const victim = browsers.find((b) => b.seatId === turnOf)!;
    const before = json(ana!.state);
    const pause = () => until(() => browsers.every((b) => b.moves.length === browsers[0]!.moves.length), "everyone to be level");

    // The random moves can leave offers waiting. A player may withdraw their own, so the faker goes for someone else's.
    const othersOffer = ana!.state!.offers.find((offer) => offer.from !== cy.seatId)?.id ?? 99;
    const fakes: unknown[] = [
      // Not their turn, or nothing to answer.
      { type: "roll" }, { type: "buy" }, { type: "endTurn" }, { type: "declareBankruptcy" }, { type: "payJailFine" },
      { type: "bid", amount: 5 }, { type: "voteKick" }, { type: "acceptTrade", offerId: 99 }, { type: "cancelTrade", offerId: othersOffer },
      { type: "build", tileIndex: 1 }, { type: "mortgage", tileIndex: 3 }, { type: "sellBuilding", tileIndex: 5 },
      { type: "offerTrade", to: victim.seatId, give: { cash: 1_000_000, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } },
      { type: "bid", amount: 1e15 },
    ];
    const count = ben!.moves.length;
    for (const action of fakes) {
      // Whatever the message says about who is sending is ignored: the sender is the connection's seat.
      const reply = await cy.socket.emitWithAck("game:move", { action, playerId: victim.seatId, from: victim.seatId } as never);
      expect(reply, JSON.stringify(action)).toMatchObject({ ok: false, error: { code: "against-rules" } });
    }
    // The server's own moves are refused outright, and reach nobody.
    for (const action of [
      { type: "removePlayer", playerId: victim.seatId, reason: "idle" },
      { type: "openKick", playerId: victim.seatId },
      { type: "closeAuction" },
    ]) {
      expect(await cy.socket.emitWithAck("game:move", { action } as never)).toMatchObject({ ok: false, error: { code: "server-only" } });
    }
    await pause();
    // Nobody was sent any of it, and the server keeps none of it.
    expect(ben!.moves.length).toBe(count);
    expect(store.game(ana!.room!.code)!.moves).toHaveLength(count);
    for (const b of browsers) expect(json(b.state)).toBe(before);
  });
});

describe("safety: a restart with a key", () => {
  const signer = new Signer("a-long-secret-key-for-tests");

  async function restart(browsers: Browser[]): Promise<void> {
    server.stop();
    await until(() => browsers.every((b) => !b.socket.connected), "the browsers to see the server gone");
    await startServer(server.address, {}, { signer });
    for (const browser of browsers) await reconnected(browser);
  }

  it("takes the browsers' own signed copies back, but not made-up moves or another player's seat", async () => {
    server.stop();
    await startServer(undefined, {}, { signer });
    const browsers = await room("Ana", "Ben", "Cy");
    const [ana, ben, cy] = browsers;
    await startGame(browsers);
    await playRandom(browsers, 15);
    const before = json(ana!.state);
    expect(ana!.start!.sig).toBeTruthy();
    expect(ana!.moves.every((m) => typeof m.sig === "string")).toBe(true);

    await restart(browsers);

    // Cy made up a move, which the server never sent: refused, and no room is opened.
    const faked = backupOf(cy!);
    faked.game = { ...faked.game, moves: [...faked.game.moves, { seq: faked.game.moves.length + 1, playerId: cy!.seatId, action: { type: "roll" }, random: 3 }] };
    expect(await cy!.socket.emitWithAck("room:restore", faked)).toMatchObject({ ok: false, error: { code: "bad-copy" } });
    expect(store.size).toBe(0);

    // Cy changing the dice of a move that was really sent: refused.
    const loaded = backupOf(cy!);
    loaded.game = { ...loaded.game, moves: loaded.game.moves.map((m, i) => (i === 2 ? { ...m, random: m.random + 1 } : m)) };
    expect(await cy!.socket.emitWithAck("room:restore", loaded)).toMatchObject({ ok: false, error: { code: "bad-copy" } });

    // A watcher has every signed move, but not Ben's token: they can't take his seat.
    const watcher = await openBrowser();
    const watched = await watcher.socket.emitWithAck("room:watch", { code: ana!.room!.code });
    expect(watched.ok).toBe(false); // the room doesn't exist until someone honest restores it
    const stolen = { ...backupOf(ana!), seatId: ben!.seatId };
    expect(await watcher.socket.emitWithAck("room:restore", stolen)).toMatchObject({ ok: false, error: { code: "bad-copy" } });
    expect(store.size).toBe(0);

    // The honest copies bring the room back, and the game goes on from where it was.
    for (const b of [ana!, ben!, cy!]) {
      const back = await b.socket.emitWithAck("room:restore", backupOf(b));
      if (!back.ok) throw new Error(back.error.message);
      adopt(b, back);
    }
    expect(browsers.map((b) => json(b.state))).toEqual(Array(3).fill(before));
    await playRandom(browsers, 5, "after");
    expect(json(ana!.state)).toBe(json(cy!.state));
  }, 30_000);
});

describe("bots in a room over sockets", () => {
  /** Ana (host, so the bot runner) and Ben, in a room for four, with Ana's bot in the third seat. */
  async function roomWithBot() {
    const [ana, ben] = await Promise.all([openBrowser("Ana"), openBrowser("Ben")]);
    const created = await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    Object.assign(ana!, { seatId: created.seatId, token: created.token, room: created.room });
    const joined = await ben!.socket.emitWithAck("room:join", { code: created.room.code, name: "Ben" });
    if (!joined.ok) throw new Error(joined.error.message);
    Object.assign(ben!, { seatId: joined.seatId, token: joined.token, room: joined.room });
    expect(await ana!.socket.emitWithAck("room:addBot")).toEqual({ ok: true });
    await until(() => ben!.room?.seats.length === 3, "Ben to see the bot");
    return { ana: ana!, ben: ben!, bot: ben!.room!.seats[2]! };
  }
  const move = (from: Browser, action: unknown, as?: string) => from.socket.emitWithAck("game:move", { action, as } as never);

  it("only the host adds a bot, everyone sees it, and the host runs it", async () => {
    const { ana, ben, bot } = await roomWithBot();
    expect(bot).toMatchObject({ bot: true });
    expect(ben.room!.botRunner).toBe(ana.seatId);
    expect(await ben.socket.emitWithAck("room:addBot")).toMatchObject({ ok: false, error: { code: "not-host" } });
    expect(await ben.socket.emitWithAck("room:removeBot", { seatId: bot.id })).toMatchObject({ ok: false, error: { code: "not-host" } });
    expect(await ana.socket.emitWithAck("room:removeBot", { seatId: bot.id })).toEqual({ ok: true });
    await until(() => ben.room?.seats.length === 2 && ben.room.botRunner === undefined, "the bot to be gone");
  });

  /** Plays the people's turns (the simplest legal moves) until it is the turn of `target`. */
  async function playUntilTurnOf(target: string, people: Browser[]): Promise<void> {
    const [first] = people;
    for (let i = 0; i < 60; i++) {
      const state = first!.state!;
      const current = state.players[state.currentPlayerIndex]!;
      if (current.id === target && state.turn.stage.type === "awaitingRoll") return;
      if (state.turn.stage.type === "auction") {
        await new Promise((resolve) => setTimeout(resolve, AUCTION_CLOSE_MS * 2)); // the server closes it
        continue;
      }
      const who = people.find((p) => p.seatId === current.id);
      if (!who) throw new Error(`${current.name} isn't one of the people: it is not ${target}'s turn yet`);
      const options = availableActions(state, current.id);
      const type = (["roll", "decline", "payTaxFlat", "endTurn"] as const).find((t) => options.includes(t));
      if (!type) throw new Error(`${current.name} has nothing simple to do (${options})`);
      await send(who, people, { type });
    }
    throw new Error(`Never reached ${target}'s turn`);
  }

  it("the game starts with the bot as a player, and only the runner can send its moves", async () => {
    const { ana, ben, bot } = await roomWithBot();
    await startGame([ana, ben]);
    expect(ben.state!.players.map((p) => !!p.bot)).toEqual([false, false, true]);
    expect(ben.start!.seats[2]).toMatchObject({ id: bot.id, bot: true });

    // A person can't play for the bot unless they are the runner, and an id that isn't a bot's is refused.
    expect(await move(ben, { type: "roll" }, bot.id)).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    expect(await move(ana, { type: "roll" }, ben.seatId)).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    expect(await move(ana, { type: "roll" }, "ghost")).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    expect(ben.moves).toHaveLength(0); // nothing of that reached the game
  });

  it("a bot's move goes out as the bot's, and every browser has the same game", async () => {
    const { ana, ben, bot } = await roomWithBot();
    await startGame([ana, ben]);
    await playUntilTurnOf(bot.id, [ana, ben]);

    expect(await move(ana, { type: "roll" }, bot.id)).toMatchObject({ ok: true });
    await until(() => ben.moves.some((m) => m.playerId === bot.id) && ana.moves.some((m) => m.playerId === bot.id), "the bot's roll to reach both");
    const rolled = ben.moves.find((m) => m.playerId === bot.id)!;
    expect(rolled.action).toEqual({ type: "roll" });
    expect(ben.refused).not.toContain(rolled.seq); // the bot's roll was its own turn's: every browser applied it
    expect(json(ana.state)).toBe(json(ben.state));
    expect(ana.state!.players.find((p) => p.id === bot.id)!.position).toBe(ben.state!.players.find((p) => p.id === bot.id)!.position);
  });

  it("the runner changes when it leaves or loses its connection, and the old runner's late move is refused", async () => {
    const { ana, ben, bot } = await roomWithBot();
    await startGame([ana, ben]);
    // The runner may speak for the bot; it isn't the bot's turn, which the rules say, not the server's check of who sends.
    expect(await move(ana, { type: "roll" }, bot.id)).toMatchObject({ ok: false, error: { code: "against-rules" } });

    // Ana's connection drops: Ben, the longest-seated of those connected, runs the bot.
    ana.socket.disconnect();
    await until(() => ben.room?.botRunner === ben.seatId, "Ben to become the runner");
    expect(await move(ben, { type: "roll" }, bot.id)).toMatchObject({ ok: false, error: { code: "against-rules" } });

    // Ana comes back: she doesn't get the bots back, and her move for the bot is refused.
    const back = await openBrowser();
    const reply = await back.socket.emitWithAck("room:rejoin", { code: ben.room!.code, token: ana.token });
    expect(reply).toMatchObject({ ok: true });
    // This browser replays the game so far, as a browser coming back does.
    if (reply.ok && reply.game) {
      back.state = reply.game.moves.reduce((state, m) => {
        const result = applyMove(state, m);
        return result.ok ? result.state : state;
      }, startOnlineGame(reply.game.start));
    }
    await until(() => ben.room?.away.length === 0, "Ana to be back");
    expect(ben.room!.botRunner).toBe(ben.seatId);
    expect(await move(back, { type: "roll" }, bot.id)).toMatchObject({ ok: false, error: { code: "not-allowed" } });

    // Ben leaves for good: Ana, the only person left, runs the bot again.
    // Listening first: nothing says which of the two browsers hears of it first.
    const updated = new Promise<Room>((resolve) => back.socket.once("room:updated", resolve));
    expect(await ben.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    expect((await updated).botRunner).toBe(ana.seatId);
  });

  it("a bot's look at an offer is passed on as the bot's, and only from the runner", async () => {
    const { ana, ben, bot } = await roomWithBot();
    await startGame([ana, ben]);
    const looks: unknown[] = [];
    ben.socket.on("offer:looking", (look) => looks.push(look));
    ana.socket.emit("offer:looking", { offerId: 3, as: bot.id });
    ben.socket.emit("offer:looking", { offerId: 4, as: bot.id }); // not the runner: ignored
    ana.socket.emit("offer:looking", { offerId: 5, as: ben.seatId }); // not a bot: ignored
    ana.socket.emit("offer:looking", { offerId: null, as: bot.id });
    await until(() => looks.length >= 2, "the looks");
    await new Promise((r) => setTimeout(r, 30));
    expect(looks).toEqual([
      { playerId: bot.id, offerId: 3 },
      { playerId: bot.id, offerId: null },
    ]);
  });

  it("a bot's chat line comes from the bot, and only the runner can send it", async () => {
    const { ana, ben, bot } = await roomWithBot();
    const heard = new Promise<ChatMessage>((resolve) => ben.socket.once("chat:message", resolve));
    expect(await ana.socket.emitWithAck("chat:send", { text: "hi all", as: bot.id })).toEqual({ ok: true });
    expect(await heard).toMatchObject({ from: bot.id, name: bot.name, text: "hi all" });
    // Not the runner, a person's id, or an unknown id: refused, and nothing is said.
    const before = ben.chat.length;
    expect(await ben.socket.emitWithAck("chat:send", { text: "hi", as: bot.id })).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    expect(await ana.socket.emitWithAck("chat:send", { text: "hi", as: ben.seatId })).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    expect(await ana.socket.emitWithAck("chat:send", { text: "hi", as: "ghost" })).toMatchObject({ ok: false, error: { code: "not-allowed" } });
    // Without `as`, a person speaks as themselves, as before.
    expect(await ana.socket.emitWithAck("chat:send", { text: "me" })).toEqual({ ok: true });
    await until(() => ben.chat.length === before + 1, "Ann's own line");
    expect(ben.chat.at(-1)).toMatchObject({ from: ana.seatId, text: "me" });
  });

  it("a room whose people have all lost their connection closes, though bots are still in it", async () => {
    const { ana, ben } = await roomWithBot();
    await startGame([ana, ben]);
    const closed = new Promise<string>((resolve) => ana.socket.once("room:closed", ({ message }) => resolve(message)));
    void closed;
    ana.socket.disconnect();
    ben.socket.disconnect();
    await until(() => store.get(ana.room!.code) === undefined, "the room to close");
  });

  it("when the last person leaves a room that has bots, the room closes", async () => {
    const [ana] = await Promise.all([openBrowser("Ana")]);
    const created = await ana!.socket.emitWithAck("room:create", { name: "Ana", maxPlayers: 3, visibility: "private" });
    if (!created.ok) throw new Error(created.error.message);
    await ana!.socket.emitWithAck("room:addBot");
    expect(await ana!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await until(() => store.get(created.room.code) === undefined, "the room to close");
  });
});

describe("public rooms that fill themselves", () => {
  /** A server whose bots come after `first` ms, then every `gap` ms: both exact (the random number is 0). */
  async function fillingServer(first: number, gap: number): Promise<void> {
    server.stop();
    await startServer(undefined, { botFill: { first: [first, first + 1000], gap: [gap, gap + 1000], random: () => 0 } });
  }
  const create = async (name: string, maxPlayers: number, visibility: "public" | "private") => {
    const browser = await openBrowser(name);
    const created = await browser.socket.emitWithAck("room:create", { name, maxPlayers, visibility });
    if (!created.ok) throw new Error(created.error.message);
    Object.assign(browser, { seatId: created.seatId, token: created.token, room: created.room });
    return browser;
  };
  const bots = (browser: Browser) => browser.room?.seats.filter((s) => s.bot).length ?? 0;
  /** When each bot count was first seen, in ms after `since`. */
  function watchBots(browser: Browser, since: number): Map<number, number> {
    const seen = new Map<number, number>();
    browser.socket.on("room:updated", (room) => {
      const n = room.seats.filter((s) => s.bot).length;
      if (!seen.has(n)) seen.set(n, Date.now() - since);
    });
    return seen;
  }

  it("the first bot comes after the first wait, then one after each gap, until the room is full", async () => {
    await fillingServer(150, 60);
    const since = Date.now();
    const ana = await create("Ana", 4, "public");
    const seen = watchBots(ana, since);
    await until(() => bots(ana) === 3, "three bots");
    expect(seen.get(1)!).toBeGreaterThanOrEqual(140);
    expect(seen.get(2)! - seen.get(1)!).toBeGreaterThanOrEqual(50);
    expect(seen.get(3)! - seen.get(2)!).toBeGreaterThanOrEqual(50);
    // The gaps are shorter than the first wait.
    expect(seen.get(2)! - seen.get(1)!).toBeLessThan(140);
    expect(ana.room!.seats).toHaveLength(4);
    // Full: no more come.
    await new Promise((r) => setTimeout(r, 200));
    expect(bots(ana)).toBe(3);
  });

  it("a person joining starts the first wait again", async () => {
    await fillingServer(250, 60);
    const ana = await create("Ana", 6, "public");
    const code = ana.room!.code;
    await new Promise((r) => setTimeout(r, 150)); // 150 ms of the 250 ms have passed
    const ben = await openBrowser("Ben");
    const joinedAt = Date.now();
    await ben.socket.emitWithAck("room:join", { code, name: "Ben" });
    await until(() => bots(ana) >= 1, "the first bot");
    expect(Date.now() - joinedAt).toBeGreaterThanOrEqual(240); // a whole wait after Ben came, not the 100 ms left
    expect(ana.room!.seats.some((s) => s.name === "Ben")).toBe(true);
  });

  it("a person who arrives in a full room takes the newest bot's seat, and the others are told", async () => {
    await fillingServer(40, 20);
    const ana = await create("Ana", 3, "public");
    await until(() => bots(ana) === 2, "the room to fill");
    const newest = ana.room!.seats.at(-1)!;
    // No bot is ever called Zed: a bot may be called Ben, and a name in the room is refused.
    const zed = await openBrowser("Zed");
    const joined = await zed.socket.emitWithAck("room:join", { code: ana.room!.code, name: "Zed" });
    expect(joined.ok).toBe(true);
    await until(() => ana.room!.seats.some((s) => s.name === "Zed"), "Ana to see Zed");
    expect(ana.room!.seats.map((s) => s.name)).toEqual(["Ana", ana.room!.seats[1]!.name, "Zed"]);
    expect(ana.room!.seats.some((s) => s.id === newest.id)).toBe(false);
    expect(bots(ana)).toBe(1);
    // The room is full again, so no bot is added.
    await new Promise((r) => setTimeout(r, 150));
    expect(bots(ana)).toBe(1);
  });

  it("a full room the host makes bigger fills again", async () => {
    await fillingServer(40, 20);
    const ana = await create("Ana", 3, "public");
    await until(() => bots(ana) === 2, "the room to fill");
    await new Promise((r) => setTimeout(r, 60)); // full: no wait is running
    expect((await ana.socket.emitWithAck("room:settings", { settings: { maxPlayers: 5 } })).ok).toBe(true);
    await until(() => bots(ana) === 4, "the new seats to fill");
  });

  it("changing a rule doesn't start the wait again", async () => {
    await fillingServer(250, 60);
    const since = Date.now();
    const ana = await create("Ana", 4, "public");
    const seen = watchBots(ana, since);
    await new Promise((r) => setTimeout(r, 180));
    expect((await ana.socket.emitWithAck("room:settings", { settings: { maxPlayers: 5 } })).ok).toBe(true);
    await until(() => bots(ana) >= 1, "the first bot");
    expect(seen.get(1)!).toBeLessThan(400); // a whole new wait would end after 430 ms
  });

  it("a private room never fills itself", async () => {
    await fillingServer(30, 10);
    const ana = await create("Ana", 4, "private");
    await new Promise((r) => setTimeout(r, 200));
    expect(bots(ana)).toBe(0);
  });

  it("stops when the host starts the game", async () => {
    await fillingServer(80, 80);
    const ana = await create("Ana", 4, "public");
    expect(await ana.socket.emitWithAck("room:addBot")).toEqual({ ok: true }); // the host adds one: 2 seats, a game can start
    await until(() => bots(ana) === 1, "the host's bot");
    expect(await ana.socket.emitWithAck("game:start")).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 300));
    expect(bots(ana)).toBe(1);
  });

  it("waits while nobody in the room is connected, and starts again when someone is back", async () => {
    await fillingServer(50, 40);
    const ana = await create("Ana", 4, "public");
    ana.socket.disconnect();
    // The first wait (50 ms) passes while she is away; her seat is given up only after 150 ms.
    await new Promise((r) => setTimeout(r, 110));
    expect(store.get(ana.room!.code)?.seats.filter((s) => s.bot) ?? []).toHaveLength(0);
    const back = await openBrowser("Ana");
    const reply = await back.socket.emitWithAck("room:rejoin", { code: ana.room!.code, token: ana.token });
    expect(reply.ok).toBe(true);
    await until(() => (store.get(ana.room!.code)?.seats.filter((s) => s.bot).length ?? 0) >= 1, "a bot after Ana came back");
  });

  it("stops when the room closes", async () => {
    await fillingServer(60, 20);
    const ana = await create("Ana", 4, "public");
    const code = ana.room!.code;
    expect(await ana.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 200));
    expect(store.get(code)).toBeUndefined();
  });
});
