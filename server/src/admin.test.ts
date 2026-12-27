/** The admin page's server side: who gets an answer, and what the open rooms look like in it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { totalValue } from "@game/shared";
import type { OneRoomAnswer } from "./adminApi.js";
import { SHORTEST_ADMIN_KEY, adminAnswer, adminKeyProblem, adminRefusal, liveAnswer, oneRoomAnswer } from "./admin.js";
import { Countries } from "./countries.js";
import { KEPT_EVENTS, RoomStore } from "./rooms.js";
import { MAX_ROWS_A_DAY, SavedRooms } from "./saving.js";
import { HISTORY_PATHS } from "./stats/history.js";
import { playMoves } from "./testing/moves.js";
import { MemoryStorage } from "./testing/storage.js";

const KEY = "k".repeat(SHORTEST_ADMIN_KEY);
const LIVE = "/admin/api/live";
const MINUTE = 60_000;

const countries = new Countries();
const WORKING = { check: () => "working" as const, used: { now: 12, most: 10_000 } };

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 27, 12) }));
afterEach(() => void vi.useRealTimers());

describe("the admin key", () => {
  const ask = (given: string | null, { key = KEY as string | undefined, method = "GET", path = LIVE } = {}) => adminRefusal(key, method, path, given)?.status ?? 200;

  it("opens the admin page, and nothing else does", () => {
    expect(ask(`Bearer ${KEY}`)).toBe(200);
    for (const given of [null, "", KEY, "Bearer ", `Bearer ${KEY}k`, `Bearer ${KEY.slice(1)}`, `bearer ${KEY}`, `Bearer ${"x".repeat(KEY.length)}`]) {
      expect(ask(given), String(given)).toBe(401);
    }
  });

  it("not set, or too short, means that there is no admin page, whatever is sent", () => {
    for (const key of [undefined, "", KEY.slice(1)]) {
      expect(adminRefusal(key, "GET", LIVE, `Bearer ${key ?? ""}`)?.status, String(key)).toBe(404);
      expect(adminRefusal(key, "GET", LIVE, null)?.status).toBe(404);
      expect(adminKeyProblem(key)).toMatch(/ADMIN_KEY/);
    }
    expect(adminKeyProblem(KEY)).toBeNull();
  });

  it("is asked for first: without it nobody learns which addresses there are", () => {
    expect(ask(null, { path: "/admin/api/other" })).toBe(401);
    expect(ask(`Bearer ${KEY}`, { path: "/admin/api/other" })).toBe(404);
    expect(ask(`Bearer ${KEY}`, { path: `${LIVE}/ABCD` })).toBe(200);
    expect(ask(null, { path: `${LIVE}/ABCD` })).toBe(401);
    for (const path of [`${LIVE}/`, `${LIVE}/abcd`, `${LIVE}/ABCD/x`, `${LIVE}/ABCDEFGHI`, `${LIVE}/..`]) expect(ask(`Bearer ${KEY}`, { path }), path).toBe(404);
    expect(ask(null, { method: "POST" })).toBe(401);
    expect(ask(`Bearer ${KEY}`, { method: "POST" })).toBe(405);
  });

  it("changes nothing but the owner's own links for posts", () => {
    const allowed = [LIVE, `${LIVE}/ABCD`, ...HISTORY_PATHS].flatMap((path) => ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((method) => ask(`Bearer ${KEY}`, { path, method }) === 200).map((method) => `${method} ${path}`));
    expect(allowed.filter((one) => !one.startsWith("GET "))).toEqual(["POST /admin/api/links", "DELETE /admin/api/links"]);
    expect(allowed).toHaveLength(HISTORY_PATHS.length + 4);
    for (const method of ["POST", "DELETE"]) expect(ask(null, { path: "/admin/api/links", method })).toBe(401);
  });
});

describe("the live answer", () => {
  it("shows a room that waits: who is in it, who is away, and since when it is open", () => {
    const store = new RoomStore();
    const ana = store.create("Ana", 4, "private");
    const { code } = ana.room;
    const ben = store.join(code, "Ben");
    store.addBot(code, ana.seat.id);
    countries.sat(code, ben.seat.id, "LK");
    store.disconnect(code, ben.seat.id);
    vi.advanceTimersByTime(3 * MINUTE);
    const { now, connections, maxRooms, stats, saved, counted, rooms } = liveAnswer(store, countries, 7, WORKING);
    expect({ connections, maxRooms, stats }).toEqual({ connections: 7, maxRooms: store.maxRooms, stats: "working" });
    expect({ saved, counted }).toEqual({ saved: { now: 0, most: MAX_ROWS_A_DAY }, counted: { now: 12, most: 10_000 } });
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ code, visibility: "private", maxPlayers: 4, game: null });
    expect(now - rooms[0]!.openedAt!).toBe(3 * MINUTE);
    expect(rooms[0]!.players.map(({ name, bot, country, host, here, playing }) => ({ name, bot, country, host, here, playing }))).toEqual([
      { name: "Ana", bot: false, country: "??", host: true, here: true, playing: null },
      { name: "Ben", bot: false, country: "LK", host: false, here: false, playing: null },
      { name: rooms[0]!.players[2]!.name, bot: true, country: null, host: false, here: false, playing: null },
    ]);
  });

  /** A game of three, 5 minutes after its room was opened, with some moves made. */
  function game(saved?: SavedRooms) {
    const store = new RoomStore({ saved });
    const ana = store.create("Ana", 4, "public");
    const { code } = ana.room;
    const [ben, cy] = [store.join(code, "Ben"), store.join(code, "Cy")];
    vi.advanceTimersByTime(5 * MINUTE);
    store.start(code, ana.seat.id);
    playMoves(store, code, 2);
    return { store, code, ana, ben, cy };
  }

  it("shows a game with the engine's own money and worth, and whose turn it is", () => {
    const { store, code } = game();
    vi.advanceTimersByTime(MINUTE);
    const { state } = store.followed(code)!;
    // Anybody's: the numbers must be the engine's, not made here.
    state.properties[1]!.owner = state.players[0]!.id;
    state.players[1]!.cash = 321;
    const { now, rooms } = liveAnswer(store, countries, 3);
    const { game: played, openedAt, players } = rooms[0]!;
    expect(played).toEqual({ beganAt: now - MINUTE, round: 1, finished: false, movedAt: now - MINUTE });
    expect(now - openedAt!).toBe(6 * MINUTE);
    expect(players.map(({ playing }) => playing!.money)).toEqual(state.players.map((p) => p.cash));
    expect(players.map(({ playing }) => playing!.worth)).toEqual(state.players.map((p) => totalValue(state, p.id)));
    expect(players[0]!.playing!.worth).toBeGreaterThan(players[0]!.playing!.money);
    expect(players.map(({ playing }) => playing!.turn)).toEqual([true, false, false]);
  });

  it("says who is out and why, and who won", () => {
    const { store, code, ana, ben, cy } = game();
    store.serverMove(code, { type: "removePlayer", playerId: ben.seat.id, reason: "left" });
    store.leave(code, ben.seat.id);
    const shown = () => Object.fromEntries(liveAnswer(store, countries, 0).rooms[0]!.players.map(({ name, here, playing }) => [name, { here, out: playing!.out, won: playing!.won, turn: playing!.turn }]));
    expect(shown()).toMatchObject({ Ana: { here: true, out: null }, Ben: { here: false, out: "left" }, Cy: { here: true, out: null } });
    store.serverMove(code, { type: "removePlayer", playerId: cy.seat.id, reason: "idle" });
    expect(shown()).toMatchObject({ Ana: { out: null, won: true, turn: false }, Ben: { won: false }, Cy: { out: "idle", won: false } });
    expect(liveAnswer(store, countries, 0).rooms[0]!.game!.finished).toBe(true);
    // The winner closes the page: the game isn't theirs any more, but it still shows who won.
    store.leave(code, ana.seat.id);
    expect(shown()).toMatchObject({ Ana: { here: false, won: true } });
  });

  it("is the same after a restart, but that everyone is away", () => {
    const storage = new MemoryStorage();
    const { store, code } = game(new SavedRooms(storage));
    const before = liveAnswer(store, countries, 3).rooms;
    const again = new RoomStore({ saved: new SavedRooms(storage) });
    again.loadSaved(10 * MINUTE);
    expect(before[0]!.game!.beganAt).toBe(before[0]!.openedAt! + 5 * MINUTE);
    // Nor is it known any more when the last move came.
    expect(liveAnswer(again, countries, 0).rooms).toEqual(before.map((room) => ({ ...room, game: { ...room.game!, movedAt: null }, players: room.players.map((player) => ({ ...player, here: false })) })));
    expect(again.followed(code)).toBeDefined();
  });

  it("opens a room saved before its times were, without them", () => {
    const storage = new MemoryStorage();
    const { code } = game(new SavedRooms(storage));
    const { openedAt: _opened, beganAt: _began, ...older } = JSON.parse(storage.texts.get(`room/${code}`)!);
    storage.texts.set(`room/${code}`, JSON.stringify(older));
    const again = new RoomStore({ saved: new SavedRooms(storage) });
    again.loadSaved(10 * MINUTE);
    expect(liveAnswer(again, countries, 0).rooms[0]).toMatchObject({ code, openedAt: null, game: { beganAt: null, round: 1 } });
  });

  it("doesn't know when a game began that a browser brought back", () => {
    const { store, code, ana } = game();
    const { start, moves } = store.game(code)!;
    const again = new RoomStore();
    again.restore({ room: ana.room, seatId: ana.seat.id, token: ana.token, game: { start, moves } });
    expect(liveAnswer(again, countries, 1).rooms[0]).toMatchObject({ code, openedAt: null, game: { beganAt: null } });
  });

  it("puts games before rooms that wait, and leaves out closed ones", () => {
    const store = new RoomStore();
    const waiting = store.create("Wim", 2, "public");
    const { code, ana, ben, cy } = (() => {
      const ana = store.create("Ana", 4, "public");
      const [ben, cy] = [store.join(ana.room.code, "Ben"), store.join(ana.room.code, "Cy")];
      store.start(ana.room.code, ana.seat.id);
      return { code: ana.room.code, ana, ben, cy };
    })();
    expect(liveAnswer(store, countries, 0).rooms.map((room) => room.code)).toEqual([code, waiting.room.code]);
    for (const { seat } of [ana, ben, cy]) store.leave(code, seat.id);
    expect(liveAnswer(store, countries, 0).rooms.map((room) => room.code)).toEqual([waiting.room.code]);
  });

  it("counts a round each time the turn has gone round the table, also past a player who is out", () => {
    const { store, code } = game();
    const turns: Array<[seat: number, round: number]> = [];
    const { players } = store.followed(code)!.state;
    for (let i = 0; i < 8; i++) {
      const { state, round } = store.followed(code)!;
      turns.push([state.currentPlayerIndex, round]);
      if (i === 4) store.serverMove(code, { type: "removePlayer", playerId: players[1]!.id, reason: "idle" });
      else endTurn(store, code);
    }
    expect(turns).toEqual([[0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2], [0, 3], [2, 3]]);
  });
});

describe("one room, opened", () => {
  function game(saved?: SavedRooms) {
    const store = new RoomStore({ saved });
    const ana = store.create("Ana", 4, "private");
    const { code } = ana.room;
    const ben = store.join(code, "Ben");
    store.start(code, ana.seat.id);
    const look = () => adminAnswer(`${LIVE}/${code}`, store, countries, 2) as OneRoomAnswer;
    return { store, code, look, ana: ana.seat.id, ben: ben.seat.id };
  }
  const kinds = ({ happened }: OneRoomAnswer) => happened.map(({ event }) => event.type);

  it("shows the game as the server follows it, without the numbers its dice come from", () => {
    const { store, code, look, ana } = game();
    store.followed(code)!.state.properties[1] = { owner: ana, buildings: 3, mortgaged: false };
    const { rng, decks, history, ...rest } = store.followed(code)!.state;
    const answer = look();
    expect(answer.game).toEqual(rest);
    expect(answer.game).not.toHaveProperty("rng");
    expect(answer.room).toEqual(liveAnswer(store, countries, 0).rooms[0]);
  });

  it("shows an auction, its bids, and how it ended", () => {
    const { store, code, look, ana, ben } = game();
    const { state } = store.followed(code)!;
    state.players[0]!.position = 1;
    state.turn.stage = { type: "awaitingBuyDecision", tileIndex: 1 };
    store.move(code, ana, { type: "decline" });
    vi.advanceTimersByTime(4000);
    store.move(code, ben, { type: "bid", amount: 20 });
    const during = look();
    expect(during.game!.turn.stage).toEqual({ type: "auction", tileIndex: 1, highBid: 20, highBidderId: ben });
    expect(kinds(during)).toEqual(["declined", "auctionStarted", "bidPlaced"]);
    expect(during.happened.map(({ at }) => during.now - at!)).toEqual([4000, 4000, 0]);
    expect(during.room!.game!.movedAt).toBe(during.now);
    store.serverMove(code, { type: "closeAuction" });
    expect(kinds(look())).toEqual(["declined", "auctionStarted", "bidPlaced", "auctionWon", "payment"]);
    expect(look().game!.properties[1]!.owner).toBe(ben);
  });

  it("shows a trade that waits for its answer", () => {
    const { store, code, look, ana, ben } = game();
    playMoves(store, code, 1);
    expect(look().game!.offers).toMatchObject([{ from: ana, to: ben, give: { cash: 1 } }]);
    expect(kinds(look())).toEqual(["tradeOffered"]);
  });

  it("shows a player who was taken out, who won, and that the room closed meanwhile", () => {
    const { store, code, look, ana, ben } = game();
    store.serverMove(code, { type: "removePlayer", playerId: ana, reason: "idle" });
    expect(kinds(look())).toEqual(["payment", "playerRemoved", "gameOver"]);
    expect(look().room!.players.map(({ playing }) => ({ out: playing!.out, won: playing!.won }))).toEqual([{ out: "idle", won: false }, { out: null, won: true }]);
    store.leave(code, ana);
    store.leave(code, ben);
    expect(look()).toEqual({ now: Date.now(), room: null, game: null, happened: [] });
  });

  it("shows a room that waits, without a game", () => {
    const store = new RoomStore();
    const { code } = store.create("Wim", 2, "public").room;
    expect(oneRoomAnswer(store, countries, code)).toMatchObject({ room: { code, game: null }, game: null, happened: [] });
  });

  it("says in which round each thing happened: a turn that begins a round is in the new one", () => {
    const { store, code, look } = game();
    for (let i = 0; i < 4; i++) endTurn(store, code);
    playMoves(store, code, 1);
    expect(look().happened.map(({ event, round }) => [event.type, round])).toEqual([["turnStarted", 1], ["turnStarted", 2], ["turnStarted", 2], ["turnStarted", 3], ["tradeOffered", 3]]);
  });

  it("puts what ends a round in that round, also in the move that begins the next", () => {
    const store = new RoomStore();
    const { room, seat } = store.create("Ana", 3, "public");
    const { code } = room;
    const last = [store.join(code, "Ben"), store.join(code, "Cy")][1]!.seat.id;
    store.start(code, seat.id);
    expect(oneRoomAnswer(store, countries, code).room!.game!.movedAt).toBe(Date.now());
    endTurn(store, code);
    endTurn(store, code);
    store.serverMove(code, { type: "removePlayer", playerId: last, reason: "idle" });
    expect(oneRoomAnswer(store, countries, code).happened.slice(2).map(({ event, round }) => [event.type, round])).toEqual([["payment", 1], ["playerRemoved", 1], ["turnStarted", 2]]);
  });

  it("keeps the last events only, and after a restart has them again, but not when they were", () => {
    const storage = new MemoryStorage();
    const { store, code, look } = game(new SavedRooms(storage));
    playMoves(store, code, KEPT_EVENTS + 5);
    const before = look();
    expect(before.happened).toHaveLength(KEPT_EVENTS);
    // The newest are kept: the last move was an offer.
    expect(kinds(before).at(-1)).toBe("tradeOffered");
    const again = new RoomStore({ saved: new SavedRooms(storage) });
    again.loadSaved(10 * MINUTE);
    const after = oneRoomAnswer(again, countries, code);
    expect(after.happened).toEqual(before.happened.map((one) => ({ ...one, at: null })));
    expect(after.room!.game!.movedAt).toBeNull();
    playMoves(again, code, 1);
    expect(oneRoomAnswer(again, countries, code)).toMatchObject({ now: Date.now(), room: { game: { movedAt: Date.now() } } });
  });
});

/** Passes the turn on, whatever the dice bring: the player is put on Start with money and nothing to decide. */
function endTurn(store: RoomStore, code: string): void {
  const game = store.followed(code)!.state;
  game.turn.stage = { type: "awaitingEndTurn" };
  game.turn.rollAgain = false;
  store.move(code, game.players[game.currentPlayerIndex]!.id, { type: "endTurn" });
}
