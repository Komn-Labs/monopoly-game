/**
 * Coming back to a game, on the real page code (`useOnlineGame`) with the real
 * server in memory: what the player sees and can do while the server is too
 * busy to take their copy of the game. The page has no browser here, only the
 * few parts of one that the code asks for.
 */
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOVE_RANDOM_LIMIT, applyMove, tileName, type TurnActionType } from "@game/shared";
import type { Connection } from "../connection.js";
import type { useOnlineGame as Hook } from "./useOnlineGame.js";
import { COPY_AGAIN_MS, COPY_TRIES } from "./onlineSession.js";
import { handleConnections } from "../../../server/src/connections.js";
import { Hub } from "../../../server/src/hub.js";
import { RoomStore } from "../../../server/src/rooms.js";
import { Signer } from "../../../server/src/signing.js";
import { TestServer, connect, dropLine, killLine } from "../../../server/src/testing/lines.js";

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

/** What the server's next random values are, when a test decides the dice. */
let luck: number | undefined;

function start(address?: string) {
  const hub = new Hub();
  store = new RoomStore({ signer, makeRandom: () => luck ?? Math.floor(Math.random() * MOVE_RANDOM_LIMIT) });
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
const until = (check: () => boolean, what: string, timeout = 3000) => vi.waitFor(() => { if (!check()) throw new Error(`Waited for ${what}; ${JSON.stringify({ ...game, room: undefined })}`); }, { timeout, interval: 5 });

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

/**
 * "While you were away" (13.4): Ana's page is hidden, asleep or gone while Bob buys a street on his. The time she is away is
 * only moved on, not waited for.
 */
describe("coming back to a game that went on", () => {
  let bob: Connection;
  let code = "";
  let ana = "";
  let passed = 0;
  let street = "";
  beforeEach(async () => {
    passed = 0;
    const now = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => now() + passed);
    await lobby().create("Ana", 2, "private");
    await until(() => game.status === "waiting", "the room");
    ({ code } = waiting().room);
    ana = waiting().me!;
    bob = connect(server.address);
    expect(await bob.emitWithAck("room:join", { code, name: "Bob" })).toMatchObject({ ok: true });
    await until(() => game.status === "waiting" && game.room.seats.length === 2, "Bob");
    await waiting().start();
    await until(() => game.status === "playing", "the game");
    if (current() === ana) {
      await buyAStreet((action) => playing().act(action));
      await playing().act("endTurn");
    }
    expect(current()).not.toBe(ana);
    await until(() => playing().state.currentPlayerIndex === state().currentPlayerIndex, "Bob's turn on Ana's page");
  });
  afterEach(() => {
    luck = undefined;
    bob.disconnect();
    vi.restoreAllMocks();
  });

  const state = () => store.followed(code)!.state;
  const current = () => state().players[state().currentPlayerIndex]!.id;
  const bobs = async (type: TurnActionType) => expect(await bob.emitWithAck("game:move", { action: { type } })).toMatchObject({ ok: true });
  /** Rolls to a street nobody has, with no double, and buys it. */
  async function buyAStreet(act: (type: TurnActionType) => Promise<void>): Promise<void> {
    for (luck = 1; luck < 1000; luck++) {
      const rolled = applyMove(state(), { seq: 0, playerId: current(), action: { type: "roll" }, random: luck });
      if (!rolled.ok) throw new Error(rolled.reason);
      const after = rolled.state;
      const [a, b] = after.turn.lastRoll!;
      if (after.turn.stage.type !== "awaitingBuyDecision" || a === b) continue;
      await act("roll");
      street = tileName(after, after.players[after.currentPlayerIndex]!.position);
      return act("buy");
    }
  }
  const show = () => Object.assign(document, { hidden: false, visibilityState: "visible" });
  const hide = () => {
    Object.assign(document, { hidden: true, visibilityState: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  /** Looked at again; socket.ts, whose listener is the first, asks the server whether it is there. */
  const look = () => {
    show();
    socket.wake();
    document.dispatchEvent(new Event("visibilitychange"));
  };
  const moment = (ms = 60) => new Promise((done) => setTimeout(done, ms));
  const secondsLeft = () => (playing().away!.turn.until! - Date.now()) / 1000;

  it("says who bought what, that it is her turn, and how long she has", async () => {
    hide();
    await buyAStreet(bobs);
    await bobs("endTurn");
    passed += 20_000;
    look();
    // Not before the server has answered: there may be more to tell.
    expect(playing().away).toBeNull();
    await until(() => playing().away != null, "what she missed");
    expect(playing().away).toMatchObject({ lines: [expect.stringContaining(`Bob bought ${street} for $`)], turn: { mine: true, text: "It is your turn" } });
    expect(playing().away!.turn.until).toBe(playing().connections!.clock!.removeAt);
    expect(playing().busy).toBe(false);
    // Closed, it doesn't come again.
    playing().dismissAway!();
    await until(() => playing().away == null, "it to go");
    hide();
    passed += 20_000;
    await bobs("roll").catch(() => undefined); // not Bob's turn: nothing happens
    look();
    await moment();
    expect(playing().away?.lines ?? []).toEqual([]);
  });

  it("when the line died after the first moves, tells all of it, with the turn and the time as they are now", async () => {
    hide();
    await buyAStreet(bobs);
    await moment();
    killLine(socket);
    await bobs("endTurn");
    passed += 20_000;
    look();
    await moment();
    // The page has Bob's street already, but not that the turn is hers.
    expect(playing().away).toBeNull();
    await until(() => playing().away != null, "what she missed", 6000);
    expect(playing().away).toMatchObject({ lines: [expect.stringContaining(street)], turn: { mine: true } });
    await until(() => playing().away!.turn.until !== null, "her time");
    expect(secondsLeft()).toBeGreaterThan(10);
  }, 10_000);

  it("a move on its way as she looks again was missed too: it isn't played on the board", async () => {
    hide();
    passed += 20_000;
    show();
    document.dispatchEvent(new Event("visibilitychange"));
    await buyAStreet(bobs);
    await until(() => playing().state.turn.stage.type === "awaitingEndTurn", "the moves");
    expect(playing().busy).toBe(false);
    socket.wake();
    await until(() => playing().away != null, "what she missed");
    expect(playing().away!.lines).toEqual([expect.stringContaining(street)]);
  });

  it("a page the phone threw away tells it too when it is opened again, but not after a quick reload", async () => {
    for (const gone of [20_000, 1000]) {
      root.unmount();
      dropLine(socket);
      await until(() => !socket.connected, "the page to be gone");
      socket.disconnect();
      if (gone === 20_000) await buyAStreet(bobs);
      else await bobs("endTurn");
      passed += gone;
      socket.connect();
      openPage();
      await until(() => game.status === "playing" && game.connections?.away.length === 0, "her game");
      await moment();
      if (gone === 20_000) expect(playing().away?.lines).toEqual([expect.stringContaining(street)]);
      else expect(playing().away).toBeNull();
    }
  });

  it("a move that was playing when the line went is in the log once", async () => {
    // With the motions of a real page, so that it is still playing.
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    Object.assign(window, { matchMedia });
    await buyAStreet(bobs);
    await until(() => playing().busy, "Bob's roll to play");
    dropLine(socket);
    await until(() => !socket.connected, "the connection to go");
    await until(() => !playing().busy, "her seat back, with the game as it is");
    hide();
    await bobs("endTurn");
    await until(() => playing().state.turn.stage.type === "awaitingRoll", "the end of Bob's turn");
    // But for "Ana's turn", which comes again and again.
    const lines = playing().log.filter((entry) => entry.turn === undefined).map((entry) => entry.text);
    expect(lines).toContainEqual(expect.stringContaining(`Bob bought ${street}`));
    expect(lines).toEqual([...new Set(lines)]);
  });

  it("goes on with the game while it is read, and says nothing of a game that is over", async () => {
    hide();
    await buyAStreet(bobs);
    passed += 20_000;
    look();
    await until(() => playing().away != null, "what she missed");
    expect(playing().away!.turn).toMatchObject({ mine: false, text: "It is Bob’s turn" });
    await bobs("endTurn");
    await until(() => playing().away!.turn.mine, "her turn");
    hide();
    await bob.emitWithAck("room:leave");
    passed += 20_000;
    look();
    await until(() => playing().state.status === "finished", "the end");
    await moment();
    expect(playing().away).toBeNull();
  });
});

it("who watches goes on watching when the connection is back, with what happened meanwhile", async () => {
  const [ana, bob] = [connect(server.address), connect(server.address)];
  const made = await ana.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "private" });
  if (!made.ok) throw new Error("no room");
  const { code } = made.room;
  await bob.emitWithAck("room:join", { code, name: "Bob" });
  await ana.emitWithAck("game:start");
  await lobby().watch(code);
  await until(() => game.status === "playing" && game.watching === true, "the game");
  const first = store.followed(code)!.state.currentPlayerIndex === 0 ? ana : bob;
  dropLine(socket);
  await until(() => !socket.connected, "the connection to go");
  expect(game).toMatchObject({ status: "playing", watching: true });
  expect(await first.emitWithAck("game:move", { action: { type: "roll" } })).toMatchObject({ ok: true });
  await until(() => socket.connected && playing().state.turn.lastRoll !== null, "the roll");
  expect(playing()).toMatchObject({ watching: true, away: null, outOfStep: false });
  ana.disconnect();
  bob.disconnect();
});

describe("the connection goes just as the player joins", () => {
  let host: Connection;
  let code = "";
  beforeEach(async () => {
    host = connect(server.address);
    const made = await host.emitWithAck("room:create", { name: "Bob", maxPlayers: 4, visibility: "private" });
    if (!made.ok) throw new Error("no room");
    ({ code } = made.room);
  });
  afterEach(() => host.disconnect());
  const names = () => store.get(code)!.seats.map((seat) => seat.name);

  it("the page says so, and asking again gives the seat that was taken", async () => {
    // The request arrives and its answer doesn't.
    const join = store.join.bind(store);
    vi.spyOn(store, "join").mockImplementationOnce((...request) => {
      const seated = join(...request);
      dropLine(socket);
      return seated;
    });
    await lobby().join(code, "Ana");
    expect(names()).toEqual(["Bob", "Ana"]);
    await until(() => game.status === "lobby" && game.error !== null, "the page to say so");
    expect(lobby().error).toContain("connection was lost");
    await until(() => lobby().connected, "the connection to be back");
    await lobby().join(code, "Ana");
    await until(() => game.status === "waiting", "the room");
    expect(names()).toEqual(["Bob", "Ana"]);
    expect(store.get(code)!.away).toEqual([]);
  });

  it("asking to watch, too", async () => {
    const asking = lobby().watch(code);
    dropLine(socket);
    await asking;
    await until(() => game.status === "lobby" && game.error !== null, "the page to say so");
  });
});
