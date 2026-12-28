/** The record of each online game, written over real connections, on Node's own SQLite. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOVE_RANDOM_LIMIT, nextRandom, seedRng } from "@game/shared";
import type { Connection } from "../../../client/src/connection.js";
import { handleConnections, type ConnectionOptions } from "../connections.js";
import { Hub } from "../hub.js";
import { RoomStore } from "../rooms.js";
import { Signer } from "../signing.js";
import { SavedRooms } from "../saving.js";
import { playByBots } from "../testing/botPlay.js";
import { TestServer, connect, dropLine } from "../testing/lines.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { MemoryStorage } from "../testing/storage.js";
import { LOST_AFTER_MS } from "./games.js";
import { Stats } from "./stats.js";

const signer = new Signer("a-long-secret-key-for-tests");
let database: NodeStatsDatabase;
let storage: MemoryStorage;
let store: RoomStore;
let stats: Stats;
let server: TestServer;
const opened: Connection[] = [];

// The same games in every run: with real luck, one in 200 was won before the 200 moves a test plays.
let luck: Parameters<typeof nextRandom>[0];
let games: number;

const serve = (options: ConnectionOptions = {}) => {
  const hub = new Hub();
  store = new RoomStore({ saved: new SavedRooms(storage), signer, makeSeed: () => `game ${++games}`, makeRandom: () => Math.floor(nextRandom(luck) * MOVE_RANDOM_LIMIT) });
  stats = new Stats(database);
  handleConnections(hub, store, { stats, version: "v1", botFill: false, rateLimits: false, emptyRoomMs: 60, ...options });
  server = new TestServer(hub);
};
const stop = () => {
  server.stop();
  opened.splice(0).forEach((connection) => connection.disconnect());
};
beforeEach(() => {
  database = new NodeStatsDatabase();
  storage = new MemoryStorage();
  luck = { rng: seedRng("the dice") };
  games = 0;
  serve();
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

const open = async (country?: string) => {
  const connection = connect(server.address, "v1", {}, { address: `203.0.113.${opened.length}`, country });
  opened.push(connection);
  await new Promise<void>((done) => connection.once("connect", done));
  return connection;
};

interface Player {
  line: Connection;
  id: string;
  token: string;
}

/** A room with a player from each country, and bots. */
async function room(countries: Array<string | undefined>, bots = 0, visibility: "public" | "private" = "public") {
  const players: Player[] = [];
  let code = "";
  for (const [i, country] of countries.entries()) {
    const line = await open(country);
    const reply = i === 0 ? await line.emitWithAck("room:create", { name: "Ana", maxPlayers: 4, visibility }) : await line.emitWithAck("room:join", { code, name: `Player ${i}` });
    if (!reply.ok) throw new Error(reply.error.message);
    code = reply.room.code;
    players.push({ line, id: reply.seatId, token: reply.token });
  }
  for (let i = 0; i < bots; i++) await players[0]!.line.emitWithAck("room:addBot");
  return { code, players, start: () => players[0]!.line.emitWithAck("game:start") };
}

const rows = () => database.sqlite.prepare("SELECT * FROM games ORDER BY started_at").all().map((row) => ({ ...row }) as Record<string, string | number | null>);
/** The records once `ready`: a game is counted after its end, in parts. */
const records = async (ready: (row: Record<string, string | number | null>) => boolean = ({ ending }) => ending !== null) => {
  await vi.waitFor(async () => {
    await stats.flush();
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().every(ready)).toBe(true);
  });
  return rows();
};

describe("a game's record", () => {
  it("is written at its start, with where the players are but not who sits where, and no name or code", async () => {
    const { code, start } = await room(["LK", "DE", undefined], 1);
    await start();
    const [row] = await records(() => true);
    expect(row).toMatchObject({ public: 1, players: 3, bots: 1, countries: '["??","DE","LK"]', version: "v1", ending: null, ended_at: null, tiles: null });
    expect(JSON.parse(row!.characters as string)).toEqual(["Blue", "Green", "Red"]);
    expect(JSON.parse(row!.settings as string)).toMatchObject({ auctions: true, startingCash: 1500 });
    expect(row!.waited).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(row)).not.toMatch(new RegExp(`Ana|Player 1|203\\.0|${code}|${store.game(code)!.start.seed}`));
  });

  it("is finished with everything that happened, once, when the game has a winner", async () => {
    const { code, start } = await room(["LK", "DE"], 0, "private");
    await start();
    // Straight into the store: 200 moves over the line take long.
    const state = playByBots(store.followed(code)!.state, "record", (playerId, action) => {
      if (playerId === "server") store.serverMove(code, action);
      else store.move(code, playerId, action);
      return { state: store.followed(code)!.state, events: [] };
    }, 200);
    expect(state.status).toBe("playing");
    await opened[1]!.emitWithAck("room:leave");
    await opened[0]!.emitWithAck("room:leave");
    const [row] = await records();
    expect(row).toMatchObject({ public: 0, ending: "winner", winner_bot: 0, winner_seat: 0, players: 2, bots: 0 });
    expect(row!.turns).toBeGreaterThan(5);
    expect(JSON.parse(row!.removals as string)).toEqual([["left", row!.rounds]]);
    const tiles = JSON.parse(row!.tiles as string) as number[][];
    expect(tiles).toHaveLength(40);
    expect(tiles.reduce((sum, [landed]) => sum + landed!, 0)).toBeGreaterThan(10);
    expect(JSON.parse(row!.dice as string)).toHaveLength(11);
    expect(rows()).toHaveLength(1);
  });

  it("says why each player was taken out: left, lost, too slow or voted out", async () => {
    for (const reason of ["left", "disconnected", "idle", "kicked"] as const) {
      const { code, players, start } = await room(["LK", "DE", "IN"]);
      await start();
      if (reason === "kicked") {
        // Only the others' votes can do that, on the player's own turn.
        store.serverMove(code, { type: "removePlayer", playerId: players[0]!.id, reason: "idle" });
        store.serverMove(code, { type: "openKick", playerId: players[1]!.id });
        await players[2]!.line.emitWithAck("game:move", { action: { type: "voteKick" } });
      } else store.serverMove(code, { type: "removePlayer", playerId: players[1]!.id, reason });
      await players[2]!.line.emitWithAck("room:leave");
      await players[0]!.line.emitWithAck("room:leave");
    }
    const all = await records();
    expect(all.map(({ removals }) => JSON.parse(removals as string))).toEqual([
      ...["left", "disconnected", "idle"].map((reason) => [[reason, 1], ["left", 1]]),
      [["idle", 1], ["kicked", 1]],
    ]);
  });

  it("has no winner when every person left, though a bot has won it then", async () => {
    const { players, start } = await room(["LK"], 2);
    await start();
    await players[0]!.line.emitWithAck("room:leave");
    expect(await records()).toMatchObject([{ ending: "everyone-left", winner_bot: null, winner_seat: null, winner_set: null, removals: '[["left",1]]' }]);
  });

  it("ends without a winner when everybody lost the connection and the room closed", async () => {
    const { start } = await room(["LK", "DE"]);
    await start();
    for (const connection of opened) connection.disconnect();
    const [row] = await records();
    expect(row).toMatchObject({ ending: "everyone-left", removals: "[]", rounds: 1 });
  });

  it("knows how players talked, but nothing they said, and who came back", async () => {
    const { code, players, start } = await room(["LK", "DE"], 1, "private");
    const [ana, ben] = players as [Player, Player];
    await start();
    await ana.line.emitWithAck("chat:send", { text: "hello there" });
    expect((await ana.line.emitWithAck("call:join", { muted: true })).ok).toBe(true);
    dropLine(ben.line);
    await vi.waitFor(() => expect(store.get(code)!.away).toEqual([ben.id]));
    const back = await open("DE");
    await back.emitWithAck("room:rejoin", { code, token: ben.token, moves: 0 });
    await back.emitWithAck("room:leave");
    await ana.line.emitWithAck("room:leave");
    const [row] = await records();
    // One alone in the live chat talks to nobody.
    expect(row).toMatchObject({ written: 1, voice: 0, live: 0, back: 1 });
    expect(JSON.stringify(row)).not.toContain("hello");
  });

  it("knows of a live chat between two, and of a voice message", async () => {
    const { players, start } = await room(["LK", "DE"], 0, "private");
    await start();
    for (const { line } of players) expect((await line.emitWithAck("call:join", { muted: true })).ok).toBe(true);
    const audio = new Uint8Array(200);
    audio.set([0x1a, 0x45, 0xdf, 0xa3]);
    expect((await players[0]!.line.emitWithAck("chat:voice", { audio, mime: "audio/webm", ms: 900 })).ok).toBe(true);
    await players[1]!.line.emitWithAck("room:leave");
    expect(await records()).toMatchObject([{ written: 0, voice: 1, live: 1 }]);
  });

  it("is written soon after the end, and only once though players stay and leave later", async () => {
    const { players, start } = await room(["LK", "DE", "IN"]);
    const [keep, hurry] = [vi.spyOn(stats, "keep"), vi.spyOn(stats, "hurry")];
    await start();
    await players[2]!.line.emitWithAck("room:leave");
    expect(hurry).not.toHaveBeenCalled();
    await players[1]!.line.emitWithAck("room:leave");
    await vi.waitFor(() => expect(hurry).toHaveBeenCalledOnce());
    await players[0]!.line.emitWithAck("room:leave");
    await new Promise((done) => setTimeout(done, 100));
    await records();
    expect(keep).toHaveBeenCalledTimes(2);
  });

  it("doesn't count what a bot writes as talk", async () => {
    const { code, players, start } = await room(["LK"], 1);
    await start();
    const bot = store.get(code)!.seats.find((seat) => seat.bot)!.id;
    expect((await players[0]!.line.emitWithAck("chat:send", { text: "beep", as: bot })).ok).toBe(true);
    await players[0]!.line.emitWithAck("room:leave");
    expect(await records()).toMatchObject([{ written: 0 }]);
  });
});

describe("a game that everyone left, brought back by a browser's copy", () => {
  /** A game of two that both lost, and Ana's copy of it. */
  const lost = async () => {
    const { code, players, start } = await room(["LK", "DE"]);
    await start();
    const [ana, ben] = players as [Player, Player];
    await ana.line.emitWithAck("chat:send", { text: "hello" });
    const { start: begun, moves } = store.game(code)!;
    const copy = structuredClone({ room: store.get(code)!, seatId: ana.id, token: ana.token, game: { start: begun, moves: [...moves] } });
    for (const connection of opened) connection.disconnect();
    const [record] = await records();
    expect(record).toMatchObject({ ending: "everyone-left", written: 1 });
    await vi.waitFor(() => expect(store.get(code)).toBeUndefined());
    return { copy, record: record!, back: ben };
  };
  const winner = (row: Record<string, unknown>) => row.ending === "winner";

  it.each([["the same server", false], ["a server that has started again", true]])("has its winner when it is played on, on %s", async (_, again) => {
    const { copy, record, back } = await lost();
    if (again) {
      stop();
      serve();
    }
    const ana = await open("LK");
    expect(await ana.emitWithAck("room:restore", copy)).toMatchObject({ ok: true });
    const ben = await open("DE");
    expect(await ben.emitWithAck("room:rejoin", { code: copy.room.code, seatId: back.id, token: back.token, moves: 0 })).toMatchObject({ ok: true });
    await ben.emitWithAck("room:leave");
    expect(await records(winner)).toMatchObject([{ id: record.id, started_at: record.started_at, winner_seat: 0, removals: '[["left",1]]', written: 1 }]);
    // Whoever leaves after that changes nothing.
    await ana.emitWithAck("room:leave");
    await new Promise((done) => setTimeout(done, 100));
    expect(await records()).toMatchObject([{ ending: "winner", winner_seat: 0 }]);
  });

  it("keeps its record when everyone leaves again", async () => {
    const { copy, record } = await lost();
    stop();
    serve();
    const ana = await open("LK");
    expect(await ana.emitWithAck("room:restore", copy)).toMatchObject({ ok: true });
    const keep = vi.spyOn(stats, "keep");
    ana.disconnect();
    await vi.waitFor(() => expect(keep).toHaveBeenCalled());
    expect(await records()).toEqual([record]);
  });
});

describe("a game over a restart", () => {
  it("keeps its record, and its start", async () => {
    const { code, players, start } = await room(["LK", "DE"]);
    await start();
    const [before] = await records(() => true);
    stop();
    serve({ emptyRoomMs: 60_000 });
    const back = await open("GB");
    expect((await back.emitWithAck("room:rejoin", { code, token: players[0]!.token, moves: 0 })).ok).toBe(true);
    await back.emitWithAck("room:leave");
    const after = await records();
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: before!.id, started_at: before!.started_at, countries: '["DE","LK"]', ending: "winner" });
  });

  it("that had ended before it keeps its record as it was", async () => {
    const { players, start } = await room(["LK", "DE"]);
    await start();
    await players[0]!.line.emitWithAck("chat:send", { text: "well played" });
    await players[1]!.line.emitWithAck("room:leave");
    const [before] = await records();
    expect(before!.written).toBe(1);
    stop();
    // It is told again, as it may have ended just before the server stopped.
    const keep = vi.spyOn(Stats.prototype, "keep");
    serve({ emptyRoomMs: 60_000 });
    await vi.waitFor(() => expect(keep).toHaveBeenCalled());
    expect(await records()).toEqual([before]);
  });

  it("is ended at the next start when its room was left long ago", async () => {
    stop();
    serve({ emptyRoomMs: 3_600_000 }); // so that it doesn't close the room itself
    const { code, start } = await room(["LK", "DE"]);
    await start();
    await stats.flush();
    // The server stops with the last player, before it can close the room.
    stop();
    await vi.waitFor(() => expect(store.allAway(code)).toBe(true));
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3_600_000);
    serve();
    const [row] = await records();
    expect(row!.ending).toBe("everyone-left");
    expect(Number(row!.ended_at) - Number(row!.started_at)).toBeLessThan(60_000);
    expect(store.size).toBe(0);
  });

  it("is lost a day after its start when nobody knows its end, but not while its room is open", async () => {
    stop();
    serve({ emptyRoomMs: 3_600_000 });
    const [gone, here] = [await room(["LK", "DE"]), await room(["IN", "FR"])];
    await gone.start();
    await here.start();
    await stats.flush();
    const stored = storage.texts;
    stop();
    await vi.waitFor(() => expect(store.allAway(here.code) && store.allAway(gone.code)).toBe(true));
    for (const key of [...stored.keys()]) if (key.includes(gone.code)) stored.delete(key);
    const later = Date.now() + LOST_AFTER_MS + 1000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    serve({ emptyRoomMs: 2 * LOST_AFTER_MS });
    stats.check();
    await stats.flush();
    const byCountry = Object.fromEntries(rows().map(({ countries, ending }) => [countries, ending]));
    expect(byCountry).toEqual({ '["DE","LK"]': "lost", '["FR","IN"]': null });
  });
});

describe("a broken database", () => {
  it("loses no game that ended meanwhile, and stops none", async () => {
    await stats.flush();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const write = vi.spyOn(database, "write").mockRejectedValue(new Error("down"));
    const { players, start } = await room(["LK", "DE"]);
    expect((await start()).ok).toBe(true);
    await stats.flush();
    const keep = vi.spyOn(stats, "keep");
    await players[1]!.line.emitWithAck("room:leave");
    await vi.waitFor(() => expect(keep).toHaveBeenCalled());
    await stats.flush();
    await stats.flush();
    write.mockRestore();
    expect(await records()).toMatchObject([{ ending: "winner" }]);
  });
});
