/**
 * Coming back to a game, on the real page code (`useOnlineGame`) with the real
 * server in memory: what the player sees and can do while the server is too
 * busy to take their copy of the game. The page has no browser here, only the
 * few parts of one that the code asks for.
 */
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Connection } from "../connection.js";
import type { useOnlineGame as Hook } from "./useOnlineGame.js";
import { COPY_AGAIN_MS, COPY_TRIES } from "./onlineSession.js";
import { handleConnections } from "../../../server/src/connections.js";
import { Hub } from "../../../server/src/hub.js";
import { RoomStore } from "../../../server/src/rooms.js";
import { Signer } from "../../../server/src/signing.js";
import { TestServer, connect, dropLine } from "../../../server/src/testing/lines.js";

const page = vi.hoisted(() => ({ socket: null as unknown, inGame: 0, told: () => {} }));
vi.mock("../socket.js", () => ({
  get socket() {
    return page.socket;
  },
  retryNow: () => {},
  countedTeller: { inGame: () => (page.inGame++, page.told()) },
}));

type Game = ReturnType<typeof Hook>;
type InGame = Extract<Game, { status: "playing" }>;
type Waiting = Extract<Game, { status: "waiting" }>;
type Lobby = Extract<Game, { status: "lobby" }>;

class Storage {
  private readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key = (i: number) => [...this.items.keys()][i] ?? null;
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

/** The parts of a browser the page's code and React ask for. */
function fakeBrowser() {
  const noop = () => {};
  const document = Object.assign(new EventTarget(), { visibilityState: "visible", hidden: false, nodeType: 9, documentElement: { style: {} }, createElement: () => ({ style: {}, setAttribute: noop }) });
  const window = Object.assign(new EventTarget(), {
    document,
    sessionStorage: new Storage(),
    localStorage: new Storage(),
    location: { pathname: "/", search: "", href: "http://test/" },
    history: { state: null, pushState: noop, replaceState: noop },
    matchMedia: () => ({ matches: true, addEventListener: noop, removeEventListener: noop }),
    HTMLIFrameElement: class {},
    dispatchEvent: () => true,
  });
  Object.assign(document, { defaultView: window });
  vi.stubGlobal("window", window);
  vi.stubGlobal("PopStateEvent", class extends Event {});
  for (const name of ["document", "sessionStorage", "localStorage", "location", "history", "matchMedia"] as const) vi.stubGlobal(name, window[name]);
  return Object.assign(new EventTarget(), { nodeType: 1, tagName: "DIV", nodeName: "DIV", ownerDocument: document, namespaceURI: "http://www.w3.org/1999/xhtml", textContent: "", removeChild: noop, appendChild: noop });
}

const signer = new Signer("a-long-secret-key-for-tests");
let store: RoomStore;
let server: TestServer;
let socket: Connection;
let root: Root;
let openPage: (strict?: boolean) => void;
let game: Game;
/** How many of the next copies the server refuses as busy, and the copies sent. */
let busy = 0;
let copies = 0;
/** What the page said about its seat when it asked to come back. */
let asked: Array<{ code: string; seatId?: string; token: string }> = [];

function start(address?: string) {
  const hub = new Hub();
  store = new RoomStore({ signer });
  handleConnections(hub, store, { botFill: false });
  server = new TestServer(hub, address);
}
const playing = () => {
  if (game.status !== "playing") throw new Error(`Not in a game: ${game.status}`);
  return game as InGame;
};
const waiting = () => {
  if (game.status !== "waiting") throw new Error(`Not in a room: ${game.status}`);
  return game as Waiting;
};
const lobby = () => {
  if (game.status !== "lobby") throw new Error(`Not at the lobby: ${game.status}`);
  return game as Lobby;
};
const until = (check: () => boolean, what: string) => vi.waitFor(() => { if (!check()) throw new Error(`Waited for ${what}; ${JSON.stringify({ ...game, room: undefined })}`); }, { timeout: 3000, interval: 5 });

beforeEach(async () => {
  const box = fakeBrowser();
  start();
  busy = copies = page.inGame = 0;
  page.told = () => {};
  asked = [];
  socket = connect(server.address);
  page.socket = socket;
  const send = socket.emitWithAck.bind(socket) as unknown as (...args: unknown[]) => Promise<unknown>;
  // The server's own refusal, as it gives it when a network has sent too much.
  socket.emitWithAck = ((event: string, ...args: unknown[]) => {
    if (event === "room:rejoin") asked.push(args[0] as (typeof asked)[number]);
    if (event !== "room:restore") return send(event, ...args);
    copies++;
    return busy-- > 0 ? Promise.resolve({ ok: false, error: { code: "too-fast", message: "You are sending too fast; wait a moment" } }) : send(event, ...args);
  }) as unknown as typeof socket.emitWithAck;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useOnlineGame } = await import("./useOnlineGame.js");
  const Page = () => ((game = useOnlineGame()), null);
  openPage = (strict = false) => {
    game = { status: "outdated" }; // nothing of the page before
    root = createRoot(box as unknown as HTMLElement);
    root.render(strict ? React.createElement(React.StrictMode, null, React.createElement(Page)) : React.createElement(Page));
  };
  openPage();
  await vi.waitFor(() => expect(game?.status === "lobby" && game.connected).toBe(true), { timeout: 5000 });
});

afterEach(async () => {
  root.unmount();
  socket.disconnect();
  server.stop();
  vi.useRealTimers();
  // React's own work after the last change: it still needs the browser.
  await new Promise((done) => setTimeout(done, 20));
  vi.unstubAllGlobals();
});

/** Ana plays a bot when the server restarts without the rooms, and is too busy for her copy `times` times. */
async function restartedWhilePlaying(times: number): Promise<string> {
  await lobby().create("Ana", 2, "private");
  await until(() => game.status === "waiting", "the room");
  const { code } = waiting().room;
  await waiting().addBot();
  await until(() => game.status === "waiting" && game.room.seats.length === 2, "the bot");
  await waiting().start();
  await until(() => game.status === "playing", "the game");
  // Only the page's own wait before it sends its copy again.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  busy = times;
  server.stop();
  start(server.address);
  await until(() => copies === 1, "the copy to be sent");
  return code;
}

it("a busy server is asked again, the player is told meanwhile, and gets their game back", async () => {
  const code = await restartedWhilePlaying(2);
  await until(() => playing().error?.includes("server is busy") === true, "the player to be told");
  await vi.advanceTimersByTimeAsync(10_000);
  await until(() => copies === 2, "the second try");
  expect(store.get(code)).toBeUndefined();
  await vi.advanceTimersByTimeAsync(10_000);
  await until(() => store.get(code) !== undefined, "the game to be back");
  await until(() => playing().error === null, "the message to go");
  expect(copies).toBe(3);
  // It proves its seat, so the server doesn't take it for a wrong room code.
  expect(asked.map(({ code, seatId, token }) => store.provesSeat(code, seatId, token))).toEqual([true]);
});

it("who leaves during the wait stays out, and a room made next is theirs, also after a lost connection", async () => {
  const old = await restartedWhilePlaying(1);
  playing().leaveGame();
  await until(() => game.status === "lobby", "the lobby");
  await lobby().create("Ana", 2, "private");
  await until(() => game.status === "waiting", "the new room");
  const { code } = waiting().room;
  // Long after the wait: nothing brings the old game back, or takes the new room away.
  await vi.advanceTimersByTimeAsync(30_000);
  expect(copies).toBe(1);
  expect(store.get(old)).toBeUndefined();
  expect(game).toMatchObject({ status: "waiting", room: { code } });
  let connects = 0;
  socket.on("connect", () => void connects++);
  dropLine(socket);
  await until(() => connects === 1 && store.get(code)!.away.length === 0, "the page to be back in its new room");
  expect(game).toMatchObject({ status: "waiting", room: { code } });
});

it("a connection lost during the wait begins again at once when it is back", async () => {
  const code = await restartedWhilePlaying(1);
  dropLine(socket);
  await until(() => store.get(code) !== undefined, "the game to be back");
  await until(() => playing().error === null, "the message to go");
  expect(copies).toBe(2);
});

/** The page is loaded again: nothing of it stays but the browser's storage. */
async function refresh(strict = false) {
  root.unmount();
  dropLine(socket);
  await until(() => !socket.connected, "the old page's connection to end");
  openPage(strict);
}
const told = () => game.status === "lobby" && game.comingBack && game.error?.includes("server is busy") === true;

it("after a refresh the player is told too, and the home page offers the seat at once when they stop waiting", async () => {
  const code = await restartedWhilePlaying(1000);
  await refresh();
  await until(told, "the player to be told");
  lobby().giveUpComingBack();
  await until(() => lobby().resumable?.code === code && !lobby().comingBack, "the seat to be offered");
  await until(() => lobby().connected, "the connection to be back");
  const sent = copies;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(copies).toBe(sent);
  busy = 0;
  await lobby().resume();
  await until(() => game.status === "playing", "the game");
  expect(store.get(code)!.away).toEqual([]);
});

it("who stops waiting just as the server takes the copy keeps the seat too", async () => {
  const code = await restartedWhilePlaying(1000);
  await refresh();
  await until(told, "the player to be told");
  busy = 0;
  const sent = copies;
  vi.advanceTimersByTime(COPY_AGAIN_MS);
  for (let i = 0; i < 100 && copies === sent; i++) await Promise.resolve();
  expect(copies).toBe(sent + 1);
  lobby().giveUpComingBack();
  await until(() => lobby().connected && lobby().resumable?.code === code, "the seat to be offered");
  // The connection is free for something else.
  expect(await socket.emitWithAck("room:watch", { code: "ZZZZ" })).toMatchObject({ ok: false, error: { code: "not-found" } });
  await lobby().resume();
  await until(() => game.status === "playing", "the game");
});

it("when the server stays busy to the end, the home page offers the seat", async () => {
  const code = await restartedWhilePlaying(1000);
  await refresh();
  await until(told, "the player to be told");
  for (let i = 0; i < COPY_TRIES && lobby().comingBack; i++) await vi.advanceTimersByTimeAsync(COPY_AGAIN_MS);
  await until(() => lobby().resumable?.code === code, "the seat to be offered");
  expect(lobby().problem).not.toBeNull();
});

it("a player is counted once they are in a game, and not in the room before it", async () => {
  await lobby().create("Ana", 2, "private");
  await until(() => game.status === "waiting", "the room");
  const { code } = waiting().room;
  await waiting().addBot();
  await until(() => game.status === "waiting" && game.room.seats.length === 2, "the bot");
  expect(page.inGame).toBe(0);
  await waiting().start();
  await until(() => page.inGame === 1, "the player to be counted");
  playing().leaveGame();
  await until(() => game.status === "lobby", "the lobby");
  // Answered after the leaving is, so that nothing is still on its way when the test ends.
  expect(await socket.emitWithAck("room:watch", { code })).toMatchObject({ ok: false, error: { code: "not-found" } });
  expect(page.inGame).toBe(1);
});

it("a player whose game was brought back after a restart is counted once the server knows their seat", async () => {
  const known: boolean[] = [];
  await restartedWhilePlaying(1);
  page.told = () => void known.push(store.size > 0);
  await vi.advanceTimersByTimeAsync(10_000);
  await until(() => copies === 2 && store.size === 1, "the game to be back");
  await until(() => known.length > 0, "the player to be counted again");
  expect(known).toEqual([true]);
  // Before that, nothing was said to a server that couldn't use it.
  expect(page.inGame).toBe(2);
});

it("React running the page's effects twice doesn't cost the seat", async () => {
  await lobby().create("Ana", 2, "private");
  await until(() => game.status === "waiting", "the room");
  const { code } = waiting().room;
  root.unmount();
  dropLine(socket);
  await new Promise<void>((done) => socket.once("connect", done));
  openPage(true);
  await until(() => game.status === "waiting", "the room again");
  await new Promise((done) => setTimeout(done, 50));
  expect(game).toMatchObject({ status: "waiting", room: { code } });
  expect(asked).toHaveLength(1);
});
