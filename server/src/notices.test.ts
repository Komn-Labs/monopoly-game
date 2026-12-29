/**
 * Who is called back to the game (13.9), over the page's own connections: the four moments, never someone who looks at the game or
 * didn't ask, and nothing kept once the seat is gone. The sender is a stand-in: it writes down what it was given. What a real one
 * does with it is push.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startOnlineGame, type GameAction, type GameState, type Notice, type PushAddress } from "@game/shared";
import { randomStep } from "../../shared/src/testing/gameCheck.js";
import type { Connection } from "../../client/src/connection.js";
import { handleConnections, type ConnectionOptions } from "./connections.js";
import { Hub } from "./hub.js";
import { AGAIN_AFTER_MS, NEARLY_OUT_MS, NEW_ADDRESS_MS, Notices, OFFER_GAP_MS } from "./notices.js";
import type { Pushed } from "./push.js";
import { RoomStore } from "./rooms.js";
import { TestServer, connect, dropLine } from "./testing/lines.js";

const KEYS = { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"), auth: Buffer.alloc(16, 9).toString("base64url") };
const phone = (name: string): PushAddress => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, ...KEYS });
const quiet = (ms = 30) => new Promise((done) => setTimeout(done, ms));

interface Player {
  name: string;
  id: string;
  token: string;
  socket: Connection;
}
let store: RoomStore;
let server: TestServer;
let code: string;
let players: Player[];
/** What was sent, in order: to whom, and what. */
let told: Array<{ to: string; notice: Notice; topic: string }>;
let result: Pushed;
const sockets: Connection[] = [];

function startServer(options: ConnectionOptions = {}): void {
  const hub = new Hub();
  store = new RoomStore();
  handleConnections(hub, store, {
    rateLimits: false,
    botFill: false,
    seatGraceMs: 60,
    emptyRoomMs: 60,
    push: {
      key: "the-public-key",
      send: async (to, notice, { topic }) => {
        told.push({ to: to.endpoint.split("/").pop()!, notice, topic });
        return result;
      },
    },
    ...options,
  });
  server = new TestServer(hub);
}

const open = (): Connection => {
  const socket = connect(server.address);
  sockets.push(socket);
  return socket;
};

/** A private room of these people, the first its host; everyone but the host has asked to be called. */
async function room(...names: string[]): Promise<void> {
  players = [];
  for (const name of names) {
    const socket = open();
    const reply = await (players.length === 0 ? socket.emitWithAck("room:create", { name, maxPlayers: 4, visibility: "private" }) : socket.emitWithAck("room:join", { code, name }));
    if (!reply.ok) throw new Error(reply.error.message);
    code = reply.room.code;
    players.push({ name, id: reply.seatId, token: reply.token, socket });
  }
  for (const { name, socket } of players.slice(1)) expect(await socket.emitWithAck("push:on", phone(name))).toEqual({ ok: true });
}
const player = (name: string) => players.find((one) => one.name === name)!;
/** The page is hidden or shown, and the server knows. */
async function looks(name: string, looking: boolean): Promise<void> {
  player(name).socket.emit("page:looking", { looking });
  await quiet(5);
}
const begin = async () => expect(await players[0]!.socket.emitWithAck("game:start")).toEqual({ ok: true });
const game = (): GameState => store.followed(code)!.state;
const onTurn = () => players.find(({ id }) => id === game().players[game().currentPlayerIndex]!.id)!;
const send = async (who: Player, action: GameAction) => expect(await who.socket.emitWithAck("game:move", { action })).toMatchObject({ ok: true });
/** Plays until it is someone else's turn. */
async function nextTurn(): Promise<void> {
  const { number } = game().turn;
  for (let i = 0; i < 60 && game().turn.number === number; i++) {
    const step = randomStep(game(), () => 0.3, true)!;
    if (step.action.type === "closeAuction") await quiet(20);
    else await send(players.find(({ id }) => id === step.playerId)!, step.action);
  }
  expect(game().turn.number).not.toBe(number);
}
async function until(name: string): Promise<void> {
  for (let i = 0; i < 6 && onTurn().name !== name; i++) await nextTurn();
  expect(onTurn().name).toBe(name);
}
const FREE = { cash: 0, tiles: [], jailCards: 0 };
const offer = (to: string): GameAction => ({ type: "offerTrade", to: player(to).id, give: { ...FREE, cash: 10 }, get: { ...FREE, cash: 5 } });

beforeEach(() => {
  told = [];
  result = "sent";
  startServer({ clockTimes: { auctionMs: 10 } });
});
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  server.stop();
});

describe("being called back", () => {
  it("when the host starts the game: everyone whose page is hidden, and the first player hears that it is their turn, once", async () => {
    await room("Ann", "Ben", "Cal");
    await looks("Ben", false);
    await looks("Cal", false);
    await begin();
    const first = onTurn().name;
    expect(told.map(({ to }) => to).sort()).toEqual(["Ben", "Cal"]);
    for (const { to, notice } of told) expect(notice).toEqual({ kind: "started", code, yourTurn: to === first });
  });

  it("keeps the seat longer in the waiting room for who can be called: a phone cuts off a page behind another app before the host starts", async () => {
    server.stop();
    startServer({ seatGraceMs: 40, calledGraceMs: 250 });
    await room("Ann", "Ben", "Cal");
    await player("Cal").socket.emitWithAck("push:off");
    for (const name of ["Ben", "Cal"]) dropLine(player(name).socket);
    await quiet(120);
    expect(store.get(code)!.seats.map(({ name }) => name)).toEqual(["Ann", "Ben"]);
    await begin();
    expect(told).toEqual([expect.objectContaining({ to: "Ben", notice: expect.objectContaining({ kind: "started" }) })]);
  });

  it("but not the host's: nobody else can start the game", async () => {
    server.stop();
    startServer({ seatGraceMs: 40, calledGraceMs: 5_000 });
    await room("Ann", "Ben");
    await player("Ann").socket.emitWithAck("push:on", phone("Ann"));
    dropLine(player("Ann").socket);
    await quiet(120);
    expect(store.get(code)!.seats.map(({ name }) => name)).toEqual(["Ben"]);
    expect(store.get(code)!.hostId).toBe(player("Ben").id);
  });

  it("does not keep it for ever", async () => {
    server.stop();
    startServer({ seatGraceMs: 10, calledGraceMs: 60 });
    await room("Ann", "Ben");
    dropLine(player("Ben").socket);
    await quiet(200);
    expect(store.get(code)!.seats.map(({ name }) => name)).toEqual(["Ann"]);
  });

  it("when it is their turn: each time once, and not while they look at the game", async () => {
    await room("Ann", "Ben");
    await begin();
    await until("Ann");
    expect(told).toEqual([]);
    await looks("Ben", false);
    await until("Ben");
    expect(told).toEqual([{ to: "Ben", notice: { kind: "turn", code }, topic: expect.stringMatching(/^[\w-]{16}-turn$/) }]);
    await looks("Ben", true);
    await until("Ann");
    await until("Ben");
    expect(told).toHaveLength(1);
  });

  it("when they are offered a trade, with who offers it", async () => {
    await room("Ann", "Ben");
    await begin();
    await until("Ann");
    await looks("Ben", false);
    await send(player("Ann"), offer("Ben"));
    expect(told).toEqual([{ to: "Ben", notice: { kind: "offer", code, from: "Ann" }, topic: expect.stringMatching(/^[\w-]{16}-offer$/) }]);
    // Offer after offer is one call, not twenty.
    await send(player("Ann"), offer("Ben"));
    expect(told).toHaveLength(1);
  });

  it("when a refused move says so, nobody is called: only what the rules allowed", async () => {
    await room("Ann", "Ben");
    await begin();
    await until("Ann");
    await looks("Ben", false);
    expect(await player("Ann").socket.emitWithAck("game:move", { action: { ...offer("Ben"), give: { ...FREE, cash: 999_999 } } as GameAction })).toMatchObject({ ok: false });
    expect(told).toEqual([]);
  });

  it("when their connection is gone too: a phone soon closes a hidden page's", async () => {
    await room("Ann", "Ben");
    await begin();
    await until("Ann");
    const ben = player("Ben").socket;
    dropLine(ben);
    ben.disconnect();
    await quiet();
    const { number } = game().turn;
    while (game().turn.number === number) await send(player("Ann"), randomStep(game(), () => 0.3, true)!.action);
    expect(told.map(({ to, notice }) => [to, notice.kind])).toEqual([["Ben", "turn"]]);
  });
});

describe("the turn clock is nearly out", () => {
  const playWith = async (nearlyOutMs: number, idleMs: number) => {
    server.stop();
    startServer({ clockTimes: { auctionMs: 10, idleMs, kickAfterMs: 100_000 }, nearlyOutMs });
    await room("Ann", "Ben");
    await begin();
    await until("Ben");
  };

  it("calls the player it runs for, once, with the time they have left", async () => {
    await playWith(1_900, 2_100);
    await looks("Ben", false);
    await quiet(100);
    expect(told).toEqual([]);
    await quiet(250);
    expect(told).toEqual([{ to: "Ben", notice: { kind: "clock", code, seconds: 2 }, topic: expect.stringMatching(/^[\w-]{16}-turn$/) }]);
    await quiet(150);
    expect(told).toHaveLength(1);
  });

  it("not someone who watched it run down, nor after they have played", async () => {
    await playWith(1_900, 2_050);
    await quiet(250);
    await looks("Ben", false);
    await quiet(100);
    expect(told).toEqual([]);
  });

  it("is far enough from the end to come back in time", () => expect(NEARLY_OUT_MS).toBe(20_000));
});

describe("who is never called", () => {
  it("someone who didn't ask, or no longer wants it", async () => {
    await room("Ann", "Ben", "Cal");
    expect(await player("Ben").socket.emitWithAck("push:off")).toEqual({ ok: true });
    for (const { name } of players) await looks(name, false);
    await begin();
    expect(told.map(({ to }) => to)).toEqual(["Cal"]); // Ann, the host, never asked.
  });

  it("someone who left, or whose room is gone: nothing of them is kept", async () => {
    await room("Ann", "Ben", "Cal");
    await looks("Ben", false);
    expect(await player("Ben").socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await looks("Cal", false);
    await begin();
    expect(told.map(({ to }) => to)).toEqual(["Cal"]);
  });

  it("the page that had the seat before, once the seat is open somewhere else", async () => {
    await room("Ann", "Ben");
    const again = open();
    expect(await again.emitWithAck("room:rejoin", { code, token: player("Ben").token })).toMatchObject({ ok: true });
    again.emit("page:looking", { looking: false });
    await quiet();
    await begin();
    expect(told).toEqual([]);
  });

  it("but someone who lost the connection and came back still is: the seat keeps the address", async () => {
    await room("Ann", "Ben");
    dropLine(player("Ben").socket);
    await quiet(40);
    const back = open();
    expect(await back.emitWithAck("room:rejoin", { code, token: player("Ben").token })).toMatchObject({ ok: true });
    back.emit("page:looking", { looking: false });
    await quiet();
    await begin();
    expect(told.map(({ to }) => to)).toEqual(["Ben"]);
  });
});

describe("what a page can ask", () => {
  it("is the key, once there is one, and only an address the server would send to, for a seat it has", async () => {
    const stranger = open();
    expect(await stranger.emitWithAck("push:key")).toEqual({ ok: true, key: "the-public-key" });
    expect(await stranger.emitWithAck("push:on", phone("x"))).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    expect(await stranger.emitWithAck("push:off")).toMatchObject({ ok: false, error: { code: "not-in-room" } });
    stranger.emit("page:looking", { looking: false });
    await room("Ann", "Ben");
    for (const wrong of [null, {}, { ...phone("x"), endpoint: "https://example.com/x" }, "x"]) {
      expect(await player("Ann").socket.emitWithAck("push:on", wrong as never)).toMatchObject({ ok: false, error: { code: "bad-message" } });
    }
    for (const wrong of [null, {}, { looking: "no" }]) player("Ben").socket.emit("page:looking", wrong as never);
    await begin();
    expect(told).toEqual([]);
  });

  it("is refused by a server with no keys, and everything else goes on", async () => {
    server.stop();
    startServer({ push: undefined });
    const socket = open();
    expect(await socket.emitWithAck("push:key")).toEqual({ ok: true, key: null });
    await socket.emitWithAck("room:create", { name: "Ann", maxPlayers: 2, visibility: "private" });
    expect(await socket.emitWithAck("push:on", phone("Ann"))).toMatchObject({ ok: false, error: { code: "not-allowed" } });
  });
});

describe("what is kept", () => {
  const state = startOnlineGame({ seats: [{ id: "a", name: "Ann", color: "#c62828" }, { id: "b", name: "Ben", color: "#1565c0" }], settings: {}, seed: "x" });
  const withOffer = (id: number): GameState => ({ ...state, offers: [{ id, from: "a", to: "b", give: FREE as never, get: FREE as never }], nextOfferId: id + 1 });

  it("goes with the room, also for a seat nobody was connected to", () => {
    const notices = new Notices(vi.fn());
    for (const [room, id] of [["ONE", "a"], ["ONE", "b"], ["TWO", "c"]] as const) notices.seated(room, id);
    notices.looking("b", false);
    notices.closed("ONE");
    expect(notices.size).toBe(1);
    notices.gone("c");
    expect(notices.size).toBe(0);
  });

  it("nothing in a game it sees for the first time is news (the server restarted)", () => {
    const send = vi.fn(async () => "sent" as const);
    const notices = new Notices(send);
    notices.seated("ONE", "b");
    notices.callAt("b", phone("Ben"));
    notices.looking("b", false);
    notices.follow("ONE", withOffer(3));
    expect(send).not.toHaveBeenCalled();
    notices.follow("ONE", withOffer(4));
    expect(send).toHaveBeenCalledOnce();
  });

  it("offers call again after a while", () => {
    const send = vi.fn(async () => "sent" as const);
    let now = 0;
    const notices = new Notices(send, () => now);
    notices.seated("ONE", "b");
    notices.callAt("b", phone("Ben"));
    notices.looking("b", false);
    notices.follow("ONE", state);
    notices.follow("ONE", withOffer(1));
    now += OFFER_GAP_MS - 1;
    notices.follow("ONE", withOffer(2));
    expect(send).toHaveBeenCalledTimes(1);
    now += 1;
    notices.follow("ONE", withOffer(3));
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("an address its service doesn't know", () => {
  const at = (turn: number, player = 1): GameState => {
    const state = startOnlineGame({ seats: [{ id: "a", name: "Ann", color: "#c62828" }, { id: "b", name: "Ben", color: "#1565c0" }], settings: {}, seed: "x" });
    return { ...state, currentPlayerIndex: player, turn: { ...state.turn, number: turn } };
  };
  /** Ben asked to be called and is away; the service's answers, a clock we move, and the timers it set. */
  function away(...answers: Pushed[]) {
    let now = 1_000_000;
    let timers: Array<{ at: number; run: () => void }> = [];
    const send = vi.fn(async (_to: PushAddress, _notice: Notice, _how: { ttlS: number; topic: string }) => answers.shift() ?? ("sent" as const));
    const notices = new Notices(send, () => now, (run, ms) => void timers.push({ at: now + ms, run }));
    notices.seated("ONE", "b");
    notices.callAt("b", phone("Ben"));
    notices.looking("b", false);
    notices.follow("ONE", at(1, 0));
    const pass = async (ms: number) => {
      await quiet(0);
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      due.forEach(({ run }) => run());
      await quiet(0);
    };
    return { notices, send, pass };
  }

  it("is asked again while it is new: the service may not have heard of it yet", async () => {
    const { notices, send, pass } = away("gone", "gone", "sent");
    notices.follow("ONE", at(2));
    await pass(AGAIN_AFTER_MS[0]!);
    expect(send).toHaveBeenCalledTimes(2);
    await pass(AGAIN_AFTER_MS[1]!);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[2]).toEqual(send.mock.calls[0]);
    await pass(AGAIN_AFTER_MS[2]!);
    expect(send).toHaveBeenCalledTimes(3);
    expect(notices.canCall("b")).toBe(true);
  });

  it("is given up for this notice after a while, and tried with the next one", async () => {
    const { notices, send, pass } = away(...Array<Pushed>(1 + AGAIN_AFTER_MS.length).fill("gone"));
    notices.follow("ONE", at(2));
    for (const ms of AGAIN_AFTER_MS) await pass(ms);
    await pass(60_000);
    expect(send).toHaveBeenCalledTimes(1 + AGAIN_AFTER_MS.length);
    notices.follow("ONE", at(4));
    expect(send).toHaveBeenCalledTimes(2 + AGAIN_AFTER_MS.length);
  });

  it("is forgotten once it is no longer new, also if the page gave it again since", async () => {
    const { notices, send, pass } = away("gone");
    await pass(NEW_ADDRESS_MS);
    notices.callAt("b", phone("Ben"));
    notices.follow("ONE", at(2));
    await pass(AGAIN_AFTER_MS[0]!);
    notices.follow("ONE", at(4));
    expect(send).toHaveBeenCalledOnce();
    expect(notices.canCall("b")).toBe(false);
  });

  it("is not asked again for what is no longer news", async () => {
    const reasons: Record<string, (notices: Notices) => void> = {
      "came back": (notices) => notices.looking("b", true),
      left: (notices) => notices.gone("b"),
      "turned them off": (notices) => notices.callAt("b"),
      "the turn is over": (notices) => notices.follow("ONE", at(3, 0)),
      "the room closed": (notices) => notices.closed("ONE"),
    };
    for (const [reason, happen] of Object.entries(reasons)) {
      const { notices, send, pass } = away("gone");
      notices.follow("ONE", at(2));
      await quiet(0);
      happen(notices);
      await pass(AGAIN_AFTER_MS[0]!);
      expect(send, reason).toHaveBeenCalledOnce();
    }
    // Told something newer in its place: only that is sent again.
    const { notices, send, pass } = away("gone", "gone");
    notices.follow("ONE", at(2));
    notices.follow("ONE", at(4));
    await pass(AGAIN_AFTER_MS[0]!);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("says that the game started, but no longer whose turn it was", async () => {
    const { notices, send, pass } = away("gone", "sent");
    notices.started("ONE", at(1), "a");
    await quiet(0);
    notices.follow("ONE", at(2, 0));
    await pass(AGAIN_AFTER_MS[0]!);
    expect(send.mock.calls.map(([, notice]) => notice)).toEqual([
      { kind: "started", code: "ONE", yourTurn: true },
      { kind: "started", code: "ONE", yourTurn: false },
    ]);
  });

  it("is asked once more when sending failed, and never forgotten for that", async () => {
    const { notices, send, pass } = away("failed", "failed");
    await pass(NEW_ADDRESS_MS);
    notices.follow("ONE", at(2));
    for (const ms of AGAIN_AFTER_MS) await pass(ms);
    expect(send).toHaveBeenCalledTimes(2);
    expect(notices.canCall("b")).toBe(true);
  });

  it("is given a topic that doesn't tell the room's code, the same for all of a seat's turns", async () => {
    const { notices, send } = away();
    notices.follow("ONE", at(2));
    notices.follow("ONE", at(4));
    const topics = send.mock.calls.map(([, , { topic }]) => topic);
    expect(topics[0]).toBe(topics[1]);
    // What a push service takes: 32 letters, digits, - and _ at most.
    expect(topics[0]).toMatch(/^[\w-]{1,32}$/);
    expect(topics[0]).not.toContain("ONE");
    const other = away();
    other.notices.follow("ONE", at(2));
    expect(other.send.mock.calls[0]![2].topic).not.toBe(topics[0]);
  });

  it("is not asked again for the clock's warning, which would no longer be true", async () => {
    const { notices, send, pass } = away("gone");
    notices.clock("ONE", "b", NEARLY_OUT_MS, NEARLY_OUT_MS);
    await pass(AGAIN_AFTER_MS[0]!);
    expect(send).toHaveBeenCalledOnce();
    expect(notices.canCall("b")).toBe(true);
  });
});
