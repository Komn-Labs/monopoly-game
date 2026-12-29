import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MOVE_RANDOM_LIMIT,
  PLAYER_COLORS,
  THEMES,
  type ErrorCode,
  type GameSoFar,
  type RoomBackup,
  startOnlineGame,
} from "@game/shared";
import { Signer } from "./signing.js";
import { SavedRooms } from "./saving.js";
import { playMoves } from "./testing/moves.js";
import { MemoryStorage } from "./testing/storage.js";
import {
  GUESS_WINDOW_MS,
  GuessLimit,
  MAX_WRONG_GUESSES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTHS,
  RoomError,
  RoomStore,
  type RoomStoreOptions,
  randomRoomCode,
} from "./rooms.js";

/**
 * A store with predictable ids (p1, p2, …), codes (AAAA, BBBB, … for public
 * rooms, AAAAAA, BBBBBB, … for private ones, unless given), seeds, random
 * values (1, 2, …) and tokens (t1, t2, …).
 */
function makeStore(codes?: string[], extra: RoomStoreOptions = {}): RoomStore {
  let nextId = 1;
  let nextCode = 0;
  let nextRandom = 1;
  let nextToken = 1;
  return new RoomStore({
    makeToken: () => `t${nextToken++}`,
    makeId: () => `p${nextId++}`,
    makeCode: (length) => {
      const index = nextCode++;
      return codes ? codes[index % codes.length]! : ROOM_CODE_ALPHABET[index % ROOM_CODE_ALPHABET.length]!.repeat(length);
    },
    makeSeed: () => "seed",
    makeRandom: () => nextRandom++,
    ...extra,
  });
}

function expectRoomError(run: () => unknown, reason: ErrorCode): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoomError);
    expect((error as RoomError).reason).toBe(reason);
    return;
  }
  expect.fail(`expected a RoomError "${reason}"`);
}

describe("room codes", () => {
  it("use only the easy-to-read letters", () => {
    for (let i = 0; i < 200; i++) {
      const code = randomRoomCode(6);
      expect(code).toHaveLength(6);
      for (const char of code) expect(ROOM_CODE_ALPHABET).toContain(char);
    }
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO0-9]/);
  });

  it("are short for a public room and long for a private one, by default", () => {
    const store = new RoomStore();
    expect(store.create("Ana", 4, "public").room.code).toMatch(/^[A-Z]{4}$/);
    expect(store.create("Ben", 4, "private").room.code).toMatch(/^[A-Z]{6}$/);
    expect(ROOM_CODE_LENGTHS).toEqual({ public: 4, private: 6 });
  });

  it("are never given to a second room while the first is open", () => {
    const store = makeStore(["AAAA", "AAAA", "AAAA", "BBBB"]);
    const first = store.create("Ana", 4, "public").room;
    const second = store.create("Ben", 4, "public").room;
    expect(first.code).toBe("AAAA");
    expect(second.code).toBe("BBBB");
  });

  it("gives up when every code tried is taken", () => {
    const store = makeStore(["AAAA"]);
    store.create("Ana", 4, "public");
    expectRoomError(() => store.create("Ben", 4, "public"), "no-free-code");
    expect(store.size).toBe(1);
  });
});

describe("creating a room", () => {
  it("puts its creator in the first seat", () => {
    const store = makeStore();
    const { room, seat, token } = store.create("  Ana ", 4, "public");
    expect(seat).toEqual({ id: "p1", name: "Ana", color: PLAYER_COLORS[0]!.value });
    const { maxPlayers: _size, ...rules } = DEFAULT_SETTINGS;
    expect(room).toEqual({ code: "AAAA", visibility: "public", maxPlayers: 4, seats: [seat], hostId: "p1", settings: rules, started: false, away: [] });
    expect(token).toBe("t1");
    expect(store.get("AAAA")).toBe(room);
  });

  it.each([1, 0, MAX_PLAYERS + 1, 3.5, Number.NaN])("refuses max players %s", (maxPlayers) => {
    const store = makeStore();
    expectRoomError(() => store.create("Ana", maxPlayers, "public"), "bad-settings");
    expect(store.size).toBe(0);
  });

  it("is public or private, as the host chooses", () => {
    const store = makeStore();
    expect(store.create("Ana", 4, "private").room).toMatchObject({ code: "AAAAAA", visibility: "private" });
    expect(store.create("Ben", 4, "public").room).toMatchObject({ code: "BBBB", visibility: "public" });
  });

  it.each(["secret", "", undefined])("refuses the room kind %j", (visibility) => {
    const store = makeStore();
    expectRoomError(() => store.create("Ana", 4, visibility as never), "bad-settings");
    expect(store.size).toBe(0);
  });

  it("allows from 2 up to MAX_PLAYERS players", () => {
    const store = makeStore();
    expect(store.create("Ana", 2, "public").room.maxPlayers).toBe(2);
    expect(store.create("Ben", MAX_PLAYERS, "public").room.maxPlayers).toBe(MAX_PLAYERS);
  });

  it.each(["", "   ", "x".repeat(MAX_NAME_LENGTH + 1)])("refuses the name %j", (name) => {
    const store = makeStore();
    expectRoomError(() => store.create(name, 4, "public"), "bad-name");
    expect(store.size).toBe(0);
  });
});

describe("joining a room", () => {
  it("takes the next seat", () => {
    const store = makeStore();
    const { room } = store.create("Ana", 4, "public");
    const { room: joined, seat } = store.join("AAAA", "Ben");
    expect(joined).toBe(room);
    expect(seat).toEqual({ id: "p2", name: "Ben", color: PLAYER_COLORS[1]!.value });
    expect(room.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);
  });

  it("finds the room whatever the case and spaces of the code", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expect(store.join(" aaaa ", "Ben").room.code).toBe("AAAA");
  });

  it("refuses a wrong code", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expectRoomError(() => store.join("ZZZZ", "Ben"), "not-found");
  });

  it("refuses a full room, up to its own max players", () => {
    const store = makeStore();
    store.create("Ana", 3, "public");
    store.join("AAAA", "Ben");
    store.join("AAAA", "Cy");
    expectRoomError(() => store.join("AAAA", "Dee"), "full");
    expect(store.get("AAAA")!.seats).toHaveLength(3);
  });

  it("refuses a bad name without taking a seat", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expectRoomError(() => store.join("AAAA", " "), "bad-name");
    expect(store.get("AAAA")!.seats).toHaveLength(1);
  });
});

describe("leaving a room", () => {
  it("frees the seat for someone else", () => {
    const store = makeStore();
    store.create("Ana", 2, "public");
    const { seat } = store.join("AAAA", "Ben");
    expectRoomError(() => store.join("AAAA", "Cy"), "full");

    const room = store.leave("AAAA", seat.id);
    expect(room?.seats.map((s) => s.name)).toEqual(["Ana"]);
    expect(store.join("AAAA", "Cy").seat.name).toBe("Cy");
  });

  it("passes the host to the longest-seated player when the host leaves", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    store.join("AAAA", "Ben");
    store.join("AAAA", "Cy");
    expect(store.leave("AAAA", "p1")?.hostId).toBe("p2");
    expect(store.leave("AAAA", "p3")?.hostId).toBe("p2");
  });

  it("closes the room when the last player leaves, and its code can be used again", () => {
    const store = makeStore(["AAAA"]);
    store.create("Ana", 4, "public");
    store.join("AAAA", "Ben");
    expect(store.leave("AAAA", "p1")).toBeDefined();
    expect(store.leave("AAAA", "p2")).toBeUndefined();
    expect(store.get("AAAA")).toBeUndefined();
    expect(store.size).toBe(0);
    expectRoomError(() => store.join("AAAA", "Cy"), "not-found");
    expect(store.create("Dee", 4, "public").room.code).toBe("AAAA");
  });

  it("does nothing for a player or room that isn't there", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expect(store.leave("AAAA", "nobody")).toBeUndefined();
    expect(store.leave("ZZZZ", "p1")).toBeUndefined();
    expect(store.get("AAAA")!.seats).toHaveLength(1);
  });
});

describe("seats", () => {
  it("have different ids, names and colours", () => {
    const store = makeStore();
    store.create("Ana", MAX_PLAYERS, "public");
    for (let i = 2; i <= MAX_PLAYERS; i++) store.join("AAAA", `Player ${i}`);
    const seats = store.get("AAAA")!.seats;
    expect(seats).toHaveLength(MAX_PLAYERS);
    for (const key of ["id", "name", "color"] as const) {
      expect(new Set(seats.map((seat) => seat[key])).size).toBe(MAX_PLAYERS);
    }
    for (const seat of seats) expect(PLAYER_COLORS.map((c) => c.value)).toContain(seat.color);
  });

  it("can't share a name, whatever its case and spaces", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expectRoomError(() => store.join("AAAA", "  aNA "), "name-taken");
    expect(store.get("AAAA")!.seats).toHaveLength(1);
  });

  it("may use a name that is taken in another room", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    store.create("Ben", 4, "public");
    expect(store.join("BBBB", "Ana").seat.name).toBe("Ana");
  });

  it("get the first free colour, including one freed by a player who left", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    store.join("AAAA", "Ben");
    store.join("AAAA", "Cy");
    store.leave("AAAA", "p2");
    expect(store.join("AAAA", "Dee").seat.color).toBe(PLAYER_COLORS[1]!.value);
    expect(store.join("AAAA", "Eve").seat.color).toBe(PLAYER_COLORS[3]!.value);
  });

  it("always find a free colour: there are enough for a full room", () => {
    expect(PLAYER_COLORS.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
  });
});

/** A store with a room AAAA: p1 (host) and p2. */
function twoInRoom(): RoomStore {
  const store = makeStore();
  store.create("Ana", 4, "public");
  store.join("AAAA", "Ben");
  return store;
}

describe("choosing a colour", () => {
  const [, blue, green] = PLAYER_COLORS.map((c) => c.value);

  it("changes the player's own seat, and the game then starts with it", () => {
    const store = twoInRoom();
    store.setColor("aaaa", "p1", green);
    expect(store.get("AAAA")!.seats.map((s) => s.color)).toEqual([green, blue]);
    expect(store.start("AAAA", "p1").seats.map((s) => s.color)).toEqual([green, blue]);
  });

  it("may be the colour the player already has, and a colour a player has given up is free", () => {
    const store = twoInRoom();
    store.setColor("AAAA", "p2", blue);
    store.setColor("AAAA", "p2", green);
    store.setColor("AAAA", "p1", blue);
    expect(store.get("AAAA")!.seats.map((s) => s.color)).toEqual([blue, green]);
  });

  it("is refused for a colour another seat has, and nothing changes", () => {
    const store = twoInRoom();
    expectRoomError(() => store.setColor("AAAA", "p1", blue), "color-taken");
    expect(store.get("AAAA")!.seats.map((s) => s.color)).toEqual([PLAYER_COLORS[0]!.value, blue]);
  });

  it.each([["a made-up colour", "#123456"], ["no colour", undefined], ["a number", 3]])("refuses %s", (_name, color) => {
    expectRoomError(() => twoInRoom().setColor("AAAA", "p1", color), "bad-message");
  });

  it("is for a seat in the room, before the game starts", () => {
    const store = twoInRoom();
    expectRoomError(() => store.setColor("AAAA", "p9", green), "not-in-room");
    expectRoomError(() => store.setColor("ZZZZ", "p1", green), "not-found");
    store.start("AAAA", "p1");
    expectRoomError(() => store.setColor("AAAA", "p1", green), "game-started");
  });
});

describe("the room's settings", () => {
  it("start as the defaults, without the room's size, which the room keeps itself", () => {
    const { maxPlayers: _size, ...rules } = DEFAULT_SETTINGS;
    expect(twoInRoom().get("AAAA")!.settings).toEqual(rules);
  });

  it("are changed by the host, one or more at a time, and the game starts with them", () => {
    const store = twoInRoom();
    store.changeSettings("aaaa", "p1", { auctions: false, startingCash: 2000 });
    store.changeSettings("AAAA", "p1", { holidayPot: true, maxPlayers: 3, themeId: "city" });
    const room = store.get("AAAA")!;
    const { maxPlayers: _size, ...rules } = DEFAULT_SETTINGS;
    expect(room.settings).toEqual({ ...rules, auctions: false, startingCash: 2000, holidayPot: true, themeId: "city" });
    expect(room.maxPlayers).toBe(3);

    const start = store.start("AAAA", "p1");
    expect(start.settings).toEqual({ ...DEFAULT_SETTINGS, auctions: false, startingCash: 2000, holidayPot: true, themeId: "city", maxPlayers: 3 });
    expect(startOnlineGame(start).settings).toEqual(start.settings);
  });

  it("set how many can join", () => {
    const store = twoInRoom();
    store.changeSettings("AAAA", "p1", { maxPlayers: 2 });
    expectRoomError(() => store.join("AAAA", "Cy"), "full");
    store.changeSettings("AAAA", "p1", { maxPlayers: 3 });
    store.join("AAAA", "Cy");
    expect(store.list()[0]).toMatchObject({ players: 3, maxPlayers: 3 });
  });

  it.each([
    ["an unknown setting", { freeParking: true }, "bad-message"],
    ["a setting of the wrong type", { auctions: "yes" }, "bad-message"],
    ["no settings", undefined, "bad-message"],
    ["starting cash that isn't a choice", { startingCash: 1234 }, "bad-settings"],
    ["starting cash past the choices", { startingCash: 1e300 }, "bad-settings"],
    ["a theme that doesn't exist", { themeId: "nope" }, "bad-settings"],
    ["a theme of the wrong type", { themeId: 1 }, "bad-message"],
    ["a size out of range", { maxPlayers: 7 }, "bad-settings"],
    ["a size that isn't whole", { maxPlayers: 2.5 }, "bad-settings"],
  ] as const)("refuses %s, and nothing changes", (_name, settings, reason) => {
    const store = twoInRoom();
    // Sent with a good change too: a refused message changes nothing at all.
    expectRoomError(() => store.changeSettings("AAAA", "p1", settings && { auctions: false, ...settings }), reason);
    const room = store.get("AAAA")!;
    expect(room.settings.auctions).toBe(true);
    expect(room.maxPlayers).toBe(4);
  });

  it("refuses a size below the seats taken", () => {
    const store = twoInRoom();
    store.join("AAAA", "Cy");
    expectRoomError(() => store.changeSettings("AAAA", "p1", { maxPlayers: 2, auctions: false }), "bad-settings");
    expect(store.get("AAAA")!.maxPlayers).toBe(4);
    expect(store.get("AAAA")!.settings.auctions).toBe(true);
  });

  it("are for the host only, before the start", () => {
    const store = twoInRoom();
    expectRoomError(() => store.changeSettings("AAAA", "p2", { auctions: false }), "not-host");
    expectRoomError(() => store.changeSettings("AAAA", "p9", { auctions: false }), "not-in-room");
    expectRoomError(() => store.changeSettings("ZZZZ", "p1", { auctions: false }), "not-found");
    store.start("AAAA", "p1");
    expectRoomError(() => store.changeSettings("AAAA", "p1", { auctions: false }), "game-started");
    expect(store.get("AAAA")!.settings.auctions).toBe(true);
  });
});

describe("starting the game", () => {
  it("gives the seats in the order they joined, the settings and a seed, and closes the room to new players", () => {
    const store = twoInRoom();
    const start = store.start("AAAA", "p1");

    expect(start).toEqual({ seats: store.get("AAAA")!.seats, settings: { ...DEFAULT_SETTINGS, maxPlayers: 4 }, seed: "seed" });
    expect(store.get("AAAA")!.started).toBe(true);
    expect(store.game("aaaa")).toEqual({ start, moves: [] });
    expectRoomError(() => store.join("AAAA", "Cy"), "game-started");
  });

  it("uses a strong random seed by default", () => {
    const store = new RoomStore();
    const { room, seat } = store.create("Ana", 2, "public");
    store.join(room.code, "Ben");
    expect(store.start(room.code, seat.id).seed).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("is for the host only, once, with at least two players", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expectRoomError(() => store.start("AAAA", "p1"), "too-few-players");
    store.join("AAAA", "Ben");
    expectRoomError(() => store.start("AAAA", "p2"), "not-host");
    expectRoomError(() => store.start("AAAA", "p9"), "not-in-room");
    expectRoomError(() => store.start("ZZZZ", "p1"), "not-found");
    store.start("AAAA", "p1");
    expectRoomError(() => store.start("AAAA", "p1"), "game-started");
  });

});

describe("moves", () => {
  it("are numbered in the order they arrive, with the sender and a fresh random value", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    const [first] = playMoves(store, "AAAA", 1);
    const [second] = playMoves(store, "AAAA", 1);

    expect(first).toEqual({ seq: 1, playerId: "p1", action: expect.objectContaining({ type: "offerTrade", to: "p2" }), random: 1 });
    expect(second).toEqual({ seq: 2, playerId: "p1", action: { type: "cancelTrade", offerId: 1 }, random: 2 });
    expect(store.game("AAAA")!.moves).toEqual([first, second]);
  });

  it("are refused when the rules refuse them, with the engine's reason, and leave nothing behind", () => {
    const storage = new MemoryStorage();
    const store = makeStore(undefined, { saved: new SavedRooms(storage) });
    store.create("Ana", 4, "public");
    store.join("AAAA", "Ben");
    store.start("AAAA", "p1");
    playMoves(store, "AAAA", 1);
    const before = structuredClone({ game: store.game("AAAA"), state: store.followed("AAAA")!.state, saved: [...storage.texts] });
    const { rows } = storage;
    for (let i = 0; i < 50; i++) {
      expectRoomError(() => store.move("AAAA", "p2", { type: "roll" }), "against-rules"); // not Ben's turn
      expectRoomError(() => store.move("AAAA", "p1", { type: "buy" }), "against-rules"); // nothing to buy
    }
    expect(() => store.move("AAAA", "p2", { type: "roll" })).toThrow("It's Ana's turn");
    expect({ game: store.game("AAAA"), state: store.followed("AAAA")!.state, saved: [...storage.texts] }).toEqual(before);
    expect(storage.rows).toBe(rows);
    // The next allowed move has the next number: no browser misses one.
    expect(store.move("AAAA", "p1", { type: "roll" }).seq).toBe(2);
  });

  it("the server's own are refused by the rules too", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    expectRoomError(() => store.serverMove("AAAA", { type: "closeAuction" }), "against-rules");
    expect(store.game("AAAA")!.moves).toEqual([]);
  });

  it("leave nothing behind if the engine fails on them: the others would miss a number and be out of step", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    const { state } = store.followed("AAAA")!;
    const players = vi.spyOn(state, "players", "get" as never).mockImplementation((() => {
      throw new Error("a bug in the engine");
    }) as never);
    expect(() => store.move("AAAA", "p1", { type: "roll" })).toThrow("a bug in the engine");
    players.mockRestore();
    expect(store.game("AAAA")!.moves).toEqual([]);
    expect(store.move("AAAA", "p1", { type: "roll" }).seq).toBe(1);
  });

  it("have random values from 0 up to MOVE_RANDOM_LIMIT by default", () => {
    const store = new RoomStore();
    const { room, seat } = store.create("Ana", 2, "public");
    store.join(room.code, "Ben");
    store.start(room.code, seat.id);
    for (let i = 0; i < 200; i++) {
      const { random } = playMoves(store, room.code, 1)[0]!;
      expect(Number.isInteger(random) && random >= 0 && random < MOVE_RANDOM_LIMIT).toBe(true);
    }
  });

  it("are refused before the game starts, from a player not in the room, and when not an action", () => {
    const store = twoInRoom();
    expectRoomError(() => store.move("AAAA", "p1", { type: "roll" }), "game-not-started");
    store.start("AAAA", "p1");
    expectRoomError(() => store.move("AAAA", "p9", { type: "roll" }), "not-in-room");
    expectRoomError(() => store.move("AAAA", "p1", { type: "cheat" }), "bad-message");
    expectRoomError(() => store.move("AAAA", "p1", { type: "build", tileIndex: 99 }), "bad-message");
    expect(store.game("AAAA")!.moves).toEqual([]);
  });

  it("from a player who left are refused; the last player out closes the room and its game", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    store.leave("AAAA", "p2");
    expectRoomError(() => store.move("AAAA", "p2", { type: "roll" }), "not-in-room");
    store.leave("AAAA", "p1");
    expect(store.get("AAAA")).toBeUndefined();
    expect(store.game("AAAA")).toBeUndefined();
  });
});


describe("the host in a game", () => {
  /** Three players, started; p1 is the host. */
  function started(): RoomStore {
    const store = twoInRoom();
    store.join("AAAA", "Cy");
    store.start("AAAA", "p1");
    return store;
  }
  const remove = (store: RoomStore, playerId: string) =>
    store.serverMove("AAAA", { type: "removePlayer", playerId, reason: "idle" });

  it("passes to the next seat still in the game when the host is taken out of it", () => {
    const store = started();
    expect(store.rehost("AAAA")).toBeUndefined();
    remove(store, "p1");
    expect(store.rehost("AAAA")?.hostId).toBe("p2");
    // Still p2: nothing more to do.
    expect(store.rehost("AAAA")).toBeUndefined();
    remove(store, "p2");
    expect(store.rehost("AAAA")?.hostId).toBe("p3");
  });

  it("stays with a player removed from the game while others are still in it, when a non-host goes", () => {
    const store = started();
    remove(store, "p2");
    expect(store.rehost("AAAA")).toBeUndefined();
    expect(store.get("AAAA")!.hostId).toBe("p1");
  });

  it("does nothing before the game starts", () => {
    expect(twoInRoom().rehost("AAAA")).toBeUndefined();
  });

  it("refuses a player's vote to open a kick: only the server opens it", () => {
    const store = started();
    expectRoomError(() => store.move("AAAA", "p2", { type: "openKick", playerId: "p1" }), "server-only");
    expectRoomError(() => store.move("AAAA", "p2", { type: "voteKick" }), "against-rules");
    store.serverMove("AAAA", { type: "openKick", playerId: "p1" });
    expect(store.move("AAAA", "p2", { type: "voteKick" }).seq).toBe(2);
  });
});

describe("chat", () => {
  it("numbers messages, names the sender from the seat and cleans the text", () => {
    const store = twoInRoom();
    const first = store.chat("aaaa", "p2", "  hi \n there\t! ");
    expect(first).toMatchObject({ id: 1, from: "p2", name: "Ben", text: "hi there !" });
    expect(store.chat("AAAA", "p1", "yo").id).toBe(2);
    expect(store.chatHistory("AAAA").map((m) => m.text)).toEqual(["hi there !", "yo"]);
  });

  it("refuses what isn't text, is empty, is too long, or comes from outside the room", () => {
    const store = twoInRoom();
    for (const text of [undefined, 3, "", " \n ", "x".repeat(MAX_CHAT_LENGTH + 1)]) {
      expectRoomError(() => store.chat("AAAA", "p1", text), "bad-message");
    }
    expectRoomError(() => store.chat("AAAA", "p9", "hi"), "not-in-room");
    expectRoomError(() => store.chat("ZZZZ", "p1", "hi"), "not-found");
    expect(store.chatHistory("AAAA")).toEqual([]);
  });

  it("is forgotten when the room closes, so a new room with the code starts empty", () => {
    const store = twoInRoom();
    store.chat("AAAA", "p1", "hi");
    store.close("AAAA");
    expect(store.chatHistory("AAAA")).toEqual([]);
  });
});

describe("the room list", () => {
  it("lists public rooms only: those taking players first, then those being played", () => {
    const store = makeStore();
    store.create("Ana", 2, "public"); // AAAA, will start
    store.create("Ben", 4, "private"); // BBBBBB, never listed
    store.create("Cy", 3, "public"); // CCCC
    store.join("AAAA", "Dee");
    store.start("AAAA", "p1");
    store.join("BBBBBB", "Eve");

    expect(store.list()).toEqual([
      { code: "CCCC", host: "Cy", players: 1, bots: 0, maxPlayers: 3, started: false, themeId: "city" },
      { code: "AAAA", host: "Ana", players: 2, bots: 0, maxPlayers: 2, started: true, themeId: "city" },
    ]);
  });

  it("says which board each room plays on: the host's choice, before the start and after it", () => {
    for (const { id: themeId } of THEMES) {
      const store = twoInRoom();
      const listed = () => store.list().map((room) => room.themeId);
      store.changeSettings("AAAA", "p1", { themeId });
      expect(listed()).toEqual([themeId]);
      store.start("AAAA", "p1");
      expect(listed()).toEqual([themeId]);
    }
  });

  it("shows the new host and drops a room once it closes", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    store.join("AAAA", "Ben");
    store.leave("AAAA", "p1");
    expect(store.list()).toEqual([{ code: "AAAA", host: "Ben", players: 1, bots: 0, maxPlayers: 4, started: false, themeId: "city" }]);
    store.leave("AAAA", "p2");
    expect(store.list()).toEqual([]);
  });
});

describe("private rooms", () => {
  it("are found by their code only, which anyone with it can join", () => {
    const store = makeStore();
    store.create("Ana", 4, "private");
    expect(store.list()).toEqual([]);
    expect(store.join(" aaaaaa", "Ben").room.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);
    expectRoomError(() => store.join("AAAA", "Cy"), "not-found");
  });
});

describe("watching", () => {
  it("anyone with the code can watch a room, public or private, before or after the start", () => {
    const store = makeStore();
    store.create("Ana", 4, "private");
    store.join("AAAAAA", "Ben");
    expect(store.watch("aaaaaa")).toEqual({ room: store.get("AAAAAA"), game: null });

    const start = store.start("AAAAAA", "p1");
    const move = store.move("AAAAAA", "p1", { type: "roll" });
    expect(store.watch("AAAAAA")).toEqual({ room: store.get("AAAAAA"), game: { start, moves: [move] } });
    expectRoomError(() => store.watch("ZZZZZZ"), "not-found");
  });

  it("gives a copy of the moves so far, which later moves don't change", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    const watching = store.watch("AAAA");
    store.move("AAAA", "p1", { type: "roll" });
    expect(watching.game!.moves).toEqual([]);
  });

  it("takes no seat, so a watcher can't move", () => {
    const store = twoInRoom();
    store.start("AAAA", "p1");
    store.watch("AAAA");
    expect(store.get("AAAA")!.seats).toHaveLength(2);
    // A watcher has no player id: any id that isn't a seat is refused.
    expectRoomError(() => store.move("AAAA", "watcher", { type: "roll" }), "not-in-room");
    expect(store.game("AAAA")!.moves).toEqual([]);
  });
});

describe("the guess limit", () => {
  const wrongCode = () => {
    throw new RoomError("not-found", "There is no room with that code");
  };

  function limitAt(start = 0) {
    let now = start;
    const limit = new GuessLimit(() => now);
    return { limit, wait: (ms: number) => (now += ms) };
  }

  it(`refuses every code, right or wrong, after ${MAX_WRONG_GUESSES} wrong ones in a minute`, () => {
    const { limit } = limitAt();
    for (let i = 0; i < MAX_WRONG_GUESSES; i++) expectRoomError(() => limit.check(wrongCode), "not-found");
    let looked = false;
    expectRoomError(
      () =>
        limit.check(() => {
          looked = true;
        }),
      "too-many-guesses",
    );
    // The right code isn't even looked up, so the answer gives nothing away.
    expect(looked).toBe(false);
  });

  it("forgets a wrong code a minute later", () => {
    const { limit, wait } = limitAt();
    expectRoomError(() => limit.check(wrongCode), "not-found");
    wait(30_000);
    for (let i = 1; i < MAX_WRONG_GUESSES; i++) expectRoomError(() => limit.check(wrongCode), "not-found");
    expectRoomError(() => limit.check(() => "room"), "too-many-guesses");
    wait(GUESS_WINDOW_MS - 30_000);
    // The first wrong code is a minute old now: one more try.
    expect(limit.check(() => "room")).toBe("room");
    expectRoomError(() => limit.check(wrongCode), "not-found");
    expectRoomError(() => limit.check(() => "room"), "too-many-guesses");
  });

  it("counts only wrong codes: a full room or a taken name is a right code", () => {
    const store = makeStore();
    store.create("Ana", 2, "private");
    store.join("AAAAAA", "Ben");
    const { limit } = limitAt();
    for (let i = 0; i < MAX_WRONG_GUESSES * 2; i++) {
      expectRoomError(() => limit.check(() => store.join("AAAAAA", "Cy")), "full");
    }
    expect(limit.check(() => store.watch("AAAAAA")).room.code).toBe("AAAAAA");
  });
});

describe("seat tokens", () => {
  it("are given to each seat, different and hard to guess, and are not in the room", () => {
    const store = new RoomStore();
    const ana = store.create("Ana", 4, "private");
    const ben = store.join(ana.room.code, "Ben");
    expect(ana.token).not.toBe(ben.token);
    for (const { token } of [ana, ben]) expect(token).toMatch(/^[\w-]{32}$/);
    expect(JSON.stringify(ana.room)).not.toContain(ana.token);
  });
});

describe("coming back to a seat", () => {
  it("a lost connection marks the seat away; its token takes it back, with the game so far", () => {
    const store = twoInRoom(); // Ana p1/t1, Ben p2/t2
    const start = store.start("AAAA", "p1");
    const move = store.move("AAAA", "p1", { type: "roll" });

    expect(store.disconnect("AAAA", "p2")?.away).toEqual(["p2"]);
    expect(store.disconnect("AAAA", "p2")?.away).toEqual(["p2"]);
    expect(store.isAway("AAAA", "p2")).toBe(true);
    expect(store.allAway("AAAA")).toBe(false);

    const back = store.rejoin(" aaaa", "t2");
    expect(back).toEqual({ room: store.get("AAAA"), seatId: "p2", token: "t2", game: { start, moves: [move] } });
    expect(back.room.away).toEqual([]);
    expect(back.room.seats).toHaveLength(2);
  });

  it("works before the game starts too, with no game to replay", () => {
    const store = twoInRoom();
    store.disconnect("AAAA", "p1");
    expect(store.rejoin("AAAA", "t1")).toMatchObject({ seatId: "p1", game: null });
  });

  it("refuses a wrong token, a token from another room, and a seat given up", () => {
    const store = twoInRoom();
    store.create("Cy", 4, "public"); // BBBB, t3
    expectRoomError(() => store.rejoin("AAAA", "t9"), "not-in-room");
    expectRoomError(() => store.rejoin("AAAA", "t3"), "not-in-room");
    expectRoomError(() => store.rejoin("AAAA", 7 as never), "not-in-room");
    expectRoomError(() => store.rejoin("ZZZZ", "t1"), "not-found");
    store.leave("AAAA", "p2");
    expectRoomError(() => store.rejoin("AAAA", "t2"), "not-in-room");
  });

  it("knows when nobody in the room is connected", () => {
    const store = twoInRoom();
    store.disconnect("AAAA", "p1");
    store.disconnect("AAAA", "p2");
    expect(store.allAway("AAAA")).toBe(true);
    expect(store.disconnect("AAAA", "p9")).toBeUndefined();
    // Leaving clears the mark too.
    store.leave("AAAA", "p2");
    expect(store.get("AAAA")!.away).toEqual(["p1"]);
  });
});

/** A started game in a private room, its moves, and the backups each player's browser would keep. */
function playedRoom(moves = 3) {
  const store = makeStore();
  store.create("Ana", 3, "private"); // AAAAAA, p1/t1
  store.join("AAAAAA", "Ben"); // p2/t2
  store.join("AAAAAA", "Cy"); // p3/t3
  // House rules of the host's choosing: a restored room must keep them.
  store.changeSettings("AAAAAA", "p1", { startingCash: 2000, auctions: false });
  store.start("AAAAAA", "p1");
  playMoves(store, "AAAAAA", moves);
  const room = structuredClone(store.get("AAAAAA")!);
  const game = structuredClone(store.game("AAAAAA")!) as GameSoFar;
  const backup = (seat: number, moveCount = game.moves.length): RoomBackup => ({
    room,
    seatId: `p${seat}`,
    token: `t${seat}`,
    game: { start: game.start, moves: game.moves.slice(0, moveCount) },
  });
  return { room, game, backup };
}

describe("restoring a room after a server restart", () => {
  it("the first browser back opens the room again as it was, with the others away", () => {
    const { room, game, backup } = playedRoom();
    const restarted = makeStore();
    const { rejoined, added } = restarted.restore(backup(2));

    expect(added).toEqual([]);
    expect(rejoined).toEqual({
      room: { ...room, away: ["p1", "p3"] },
      seatId: "p2",
      token: "t2",
      game,
    });
    expect(restarted.list()).toEqual([]);
    // The game goes on, numbered after the restored moves.
    expect(playMoves(restarted, room.code, 1)[0]!.seq).toBe(4);
  });

  it("then lets the others back with their own copies, which must agree", () => {
    const { game, backup } = playedRoom();
    const restarted = makeStore();
    restarted.restore(backup(1));

    // Ben's copy is the same: back in his seat.
    expect(restarted.restore(backup(2)).rejoined.room.away).toEqual(["p3"]);
    // Cy missed the last move: back too, and gets every move to replay.
    const cy = restarted.restore(backup(3, 2));
    expect(cy.added).toEqual([]);
    expect(cy.rejoined.game).toEqual(game);
    expect(cy.rejoined.room.away).toEqual([]);
    // Coming back once more (a refresh) works with the token as usual.
    restarted.disconnect("AAAAAA", "p3");
    expect(restarted.rejoin("AAAAAA", "t3").seatId).toBe("p3");
  });

  it("a game from before the server refused moves comes back with them: they keep their number and change nothing", () => {
    const { backup } = playedRoom(1);
    const old = backup(1);
    old.game.moves.push({ seq: 2, playerId: "p2", action: { type: "roll" }, random: 5 });
    const restarted = makeStore();
    expect(restarted.restore(old).rejoined.game!.moves).toHaveLength(2);
    expect(restarted.followed("AAAAAA")!.state.turn.lastRoll).toBeNull();
    expect(playMoves(restarted, "AAAAAA", 1)[0]!.seq).toBe(3);
  });

  it("takes the moves the first browser back had missed from the next one, to send to the others", () => {
    const { game, backup } = playedRoom();
    const restarted = makeStore();
    restarted.restore(backup(1, 1));
    const ben = restarted.restore(backup(2));
    expect(ben.added).toEqual(game.moves.slice(1));
    expect(restarted.game("AAAAAA")!.moves).toEqual(game.moves);
  });

  it("ends the game when the copies differ: nobody can tell which is right", () => {
    const { backup } = playedRoom();
    const restarted = makeStore();
    restarted.restore(backup(1));
    const forged = backup(2);
    forged.game.moves[1] = { ...forged.game.moves[1]!, random: 12345 };
    expectRoomError(() => restarted.restore(forged), "moves-differ");
  });

  it("refuses a game whose code now belongs to a new room, a seat that isn't in the game, and someone else's seat", () => {
    const { backup } = playedRoom();
    const restarted = makeStore();
    restarted.create("Dee", 4, "private"); // AAAAAA again, a new room
    expectRoomError(() => restarted.restore(backup(1)), "not-found");

    const other = makeStore();
    expectRoomError(() => other.restore({ ...backup(1), seatId: "p9" }), "not-in-room");
    other.restore(backup(1));
    // Ana is back with t1: nobody else can claim her seat now.
    expectRoomError(() => other.restore({ ...backup(1), token: "t2" }), "not-in-room");
  });

  it.each<[string, (backup: RoomBackup) => unknown]>([
    ["nothing", () => undefined],
    ["no token", (b) => ({ ...b, token: "" })],
    ["a code with digits", (b) => ({ ...b, room: { ...b.room, code: "AAAA11" } })],
    ["a private room with a short code", (b) => ({ ...b, room: { ...b.room, code: "AAAA" } })],
    ["an unknown room kind", (b) => ({ ...b, room: { ...b.room, visibility: "secret" } })],
    ["too many players", (b) => ({ ...b, room: { ...b.room, maxPlayers: 2 } })],
    ["bad settings", (b) => ({ ...b, game: { ...b.game, start: { ...b.game.start, settings: { startingCash: "lots" } } } })],
    ["a seat without a name", (b) => ({ ...b, game: { ...b.game, start: { ...b.game.start, seats: [{ id: "p1" }] } } })],
    ["moves out of order", (b) => ({ ...b, game: { ...b.game, moves: [...b.game.moves].reverse() } })],
    ["a move that isn't an action", (b) => ({ ...b, game: { ...b.game, moves: [{ ...b.game.moves[0]!, action: { type: "cheat" } }] } })],
    ["a random value out of range", (b) => ({ ...b, game: { ...b.game, moves: [{ ...b.game.moves[0]!, random: -1 }] } })],
  ])("refuses a copy with %s, and opens no room", (_name, spoil) => {
    const { backup } = playedRoom();
    const restarted = makeStore();
    expectRoomError(() => restarted.restore(spoil(backup(1))), "bad-message");
    expect(restarted.size).toBe(0);
  });

  it("closing a room forgets it, its game and its tokens", () => {
    const { backup } = playedRoom();
    const restarted = makeStore();
    restarted.restore(backup(1));
    restarted.close("aaaaaa");
    expect(restarted.get("AAAAAA")).toBeUndefined();
    expect(restarted.game("AAAAAA")).toBeUndefined();
    expectRoomError(() => restarted.rejoin("AAAAAA", "t1"), "not-found");
  });
});

describe("names", () => {
  it("are cleaned: hidden and direction-changing characters go, spaces are squeezed", () => {
    const store = makeStore();
    expect(store.create("  A\u200bna \u202e Lee ", 4, "public").seat.name).toBe("Ana Lee");
    expect(store.join("AAAA", "B\u0000en\u2066").seat.name).toBe("Ben");
  });

  it("can't be made to look like another player's by hidden characters", () => {
    const store = makeStore();
    store.create("Ana", 4, "public");
    expectRoomError(() => store.join("AAAA", "A\u200bna"), "name-taken");
    expectRoomError(() => store.join("AAAA", "ANA"), "name-taken");
  });

  it("must be text with something visible in it, of a sane length", () => {
    const store = makeStore();
    for (const name of [undefined, 5, null, {}, ["Ana"], "", "\u200b\u202e", "x".repeat(MAX_NAME_LENGTH + 1), "y".repeat(10_000)]) {
      expectRoomError(() => store.create(name as never, 4, "public"), "bad-name");
    }
    expect(store.size).toBe(0);
    // MAX_NAME_LENGTH counts characters you see, not hidden ones or the halves of an emoji.
    expect(store.create("😀".repeat(MAX_NAME_LENGTH), 4, "public").seat.name).toBe("😀".repeat(MAX_NAME_LENGTH));
  });
});

describe("how many rooms the server holds", () => {
  it("refuses a new room once the limit is reached, and takes one again when a room closes", () => {
    const store = makeStore(undefined, { maxRooms: 2 });
    store.create("Ana", 2, "public");
    const { room } = store.create("Ben", 2, "public");
    expectRoomError(() => store.create("Cy", 2, "public"), "server-busy");
    store.close(room.code);
    expect(store.create("Cy", 2, "public").room.code).toBeTruthy();
  });

  it("a room opened again from a browser's copy counts too; coming back to one that is open doesn't", () => {
    const { backup } = playedRoom();
    const store = makeStore(["BBBB", "CCCC"], { maxRooms: 1 });
    const other = store.create("Di", 2, "public");
    expectRoomError(() => store.restore(backup(1)), "server-busy");
    expect(store.size).toBe(1);
    store.close(other.room.code);
    expect(store.restore(backup(1)).opened).toBe(true);
    expect(store.restore(backup(2)).opened).toBe(false);
  });

  it("keeps the recordings of all rooms within one limit: the newest stay, and no message is lost", () => {
    let now = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => ++now);
    const store = makeStore(undefined, { maxKeptSound: 250 });
    const [a, b] = [store.create("Ana", 2, "public"), store.create("Ben", 2, "public")];
    const speak = ({ room, seat }: typeof a) => store.chatVoice(room.code, seat.id, { audio: Buffer.alloc(100), mime: "audio/webm", ms: 5 });
    const kept = ({ room }: typeof a) => store.chatHistory(room.code).map((m) => m.voice!.audio !== null);
    speak(a);
    speak(b);
    expect([kept(a), kept(b)]).toEqual([[true], [true]]);
    // The third is too much: the oldest goes, though it is another room's.
    expect(speak(b).voice!.audio).not.toBeNull();
    expect([kept(a), kept(b)]).toEqual([[false], [true, true]]);
    speak(a);
    expect([kept(a), kept(b)]).toEqual([[false, true], [false, true]]);
    clock.mockRestore();
  });
});

describe("restoring with a key", () => {
  const signer = new Signer("a-long-secret-key-for-tests");

  /** A signed room of three, with moves, as a browser would have it, and a store that knows nothing, as after a restart. */
  function signedRoom() {
    const store = makeStore(undefined, { signer });
    store.create("Ana", 3, "private");
    store.join("AAAAAA", "Ben");
    store.join("AAAAAA", "Cy");
    store.start("AAAAAA", "p1");
    playMoves(store, "AAAAAA", 3);
    const room = structuredClone(store.get("AAAAAA")!);
    const game = structuredClone(store.game("AAAAAA")!) as GameSoFar;
    const tokens = [1, 2, 3].map((n) => signer.tokenFor("AAAAAA", `p${n}`));
    const backup = (seat: number): RoomBackup => ({
      room,
      seatId: `p${seat}`,
      token: tokens[seat - 1]!,
      game: structuredClone(game),
    });
    return { store, room, game, tokens, backup, restarted: () => makeStore(undefined, { signer }) };
  }

  it("signs the start and every move, and derives seat tokens from the key", () => {
    const { store, game, tokens } = signedRoom();
    expect(signer.startIsValid("AAAAAA", game.start)).toBe(true);
    for (const move of game.moves) expect(signer.moveIsValid("AAAAAA", game.start.seed, move)).toBe(true);
    expect(store.rejoin("AAAAAA", tokens[1]!).seatId).toBe("p2");
  });

  it("opens the room again from a copy the server made, and takes the others' copies", () => {
    const { backup, restarted, game } = signedRoom();
    const store = restarted();
    expect(store.restore(backup(2)).rejoined.game).toEqual(game);
    expect(store.restore(backup(3)).rejoined.room.away).toEqual(["p1"]);
  });

  it("refuses a copy with a made-up move, a changed move, or a changed start, as one the server didn't make", () => {
    const { backup, restarted } = signedRoom();
    const added = backup(2);
    added.game.moves.push({ seq: 4, playerId: "p1", action: { type: "roll" }, random: 7 });
    const changed = backup(2);
    changed.game.moves[1] = { ...changed.game.moves[1]!, random: 99 };
    const retimed = backup(2);
    retimed.game.moves[0] = { ...retimed.game.moves[0]!, playerId: "p2" };
    const reseeded = backup(2);
    reseeded.game.start = { ...reseeded.game.start, seed: "chosen-seed" };
    const unsigned = backup(2);
    delete unsigned.game.moves[2]!.sig;
    // Only how the game began is changed (the moves are the server's): the start's own signature catches it.
    const renamed = backup(2);
    renamed.game.start = { ...renamed.game.start, seats: renamed.game.start.seats.map((seat) => (seat.id === "p3" ? { ...seat, name: "Eve" } : seat)) };
    const reset = backup(2);
    reset.game.start = { ...reset.game.start, settings: { startingCash: 3000 } };
    const unsignedStart = backup(2);
    delete unsignedStart.game.start.sig;
    for (const bad of [added, changed, retimed, reseeded, unsigned, renamed, reset, unsignedStart]) {
      const store = restarted();
      expectRoomError(() => store.restore(bad), "bad-copy");
      expect(store.size).toBe(0);
    }
  });

  it("refuses someone who has the game (a watcher) but not the seat's token", () => {
    const { backup, restarted, tokens } = signedRoom();
    for (const token of ["guess", tokens[0]!, "t2"]) {
      expectRoomError(() => restarted().restore({ ...backup(2), token }), "bad-copy");
    }
    expectRoomError(() => restarted().restore({ ...backup(2), token: "" }), "bad-message");
    // Nor a seat's token for a seat that isn't theirs.
    expectRoomError(() => restarted().restore({ ...backup(2), seatId: "p3" }), "bad-copy");
  });

  it("refuses moves of another game that had the same room code", () => {
    const { backup, restarted } = signedRoom();
    const other = makeStore(undefined, { signer, makeSeed: () => "other-seed" });
    other.create("Ana", 3, "private");
    other.join("AAAAAA", "Ben");
    other.join("AAAAAA", "Cy");
    other.start("AAAAAA", "p1");
    playMoves(other, "AAAAAA", 1);
    const spliced = backup(2);
    spliced.game.moves[0] = structuredClone(other.game("AAAAAA")!.moves[0]!);
    expectRoomError(() => restarted().restore(spliced), "bad-copy");
  });

  it("refuses a copy from a server with another key", () => {
    const { backup } = signedRoom();
    expectRoomError(() => makeStore(undefined, { signer: new Signer("some-other-long-secret!!") }).restore(backup(2)), "bad-copy");
  });

  it("without a key copies are trusted as before (development)", () => {
    const { backup } = playedRoom();
    expect(() => makeStore().restore(backup(2))).not.toThrow();
  });
});

describe("bots in a room", () => {
  /** A private room with a host (p1), a guest (p2), room for four, and bots named from a fixed random number. */
  const roomWith = (float = 0.3) => {
    const store = makeStore(undefined, { makeFloat: () => float });
    const { room } = store.create("Ana", 4, "private");
    store.join(room.code, "Ben");
    return { store, code: room.code };
  };

  it("the host adds a bot: the next seat, a name nobody has, a free colour, and the host runs it", () => {
    const { store, code } = roomWith();
    const room = store.addBot(code, "p1");
    const bot = room.seats[2]!;
    expect(bot).toMatchObject({ bot: true });
    expect(["Ana", "Ben"]).not.toContain(bot.name);
    expect(new Set(room.seats.map((s) => s.color)).size).toBe(3);
    expect(room.botRunner).toBe("p1");
    expect(room.hostId).toBe("p1");
    // A bot has no seat token: nobody can come back to it.
    expectRoomError(() => store.rejoin(code, "t3"), "not-in-room");
  });

  it("never gives a bot a name already in the room, whatever the random number", () => {
    for (const float of [0, 0.25, 0.5, 0.75, 0.999]) {
      const { store, code } = roomWith(float);
      store.addBot(code, "p1");
      const room = store.addBot(code, "p1");
      expect(new Set(room.seats.map((s) => s.name.toLowerCase())).size).toBe(4);
    }
  });

  it("only the host adds or removes bots, before the start, while there is room", () => {
    const { store, code } = roomWith();
    expectRoomError(() => store.addBot(code, "p2"), "not-host");
    const room = store.addBot(code, "p1");
    const botId = room.seats[2]!.id;
    expectRoomError(() => store.removeBot(code, "p2", botId), "not-host");
    expectRoomError(() => store.removeBot(code, "p1", "p2"), "bad-message"); // a person's seat is not a bot's
    expectRoomError(() => store.removeBot(code, "p1", "nobody"), "bad-message");
    const secondId = store.addBot(code, "p1").seats[3]!.id;
    expectRoomError(() => store.addBot(code, "p1"), "full");
    expect(store.removeBot(code, "p1", botId).seats.some((s) => s.id === botId)).toBe(false);
    store.start(code, "p1");
    expectRoomError(() => store.addBot(code, "p1"), "game-started");
    expectRoomError(() => store.removeBot(code, "p1", secondId), "game-started");
  });

  it("a bot takes a seat toward the two the game needs, and it has no runner without bots", () => {
    const store = makeStore();
    const { room } = store.create("Ana", 3, "private");
    expect(room.botRunner).toBeUndefined();
    expectRoomError(() => store.start(room.code, "p1"), "too-few-players");
    store.addBot(room.code, "p1");
    expect(store.start(room.code, "p1").seats.map((s) => !!s.bot)).toEqual([false, true]);
    const alone = makeStore().create("Ana", 3, "private").room;
    expect(alone.botRunner).toBeUndefined();
  });

  it("the host role never passes to a bot, and a room with only bots left closes", () => {
    const { store, code } = roomWith();
    store.addBot(code, "p1");
    // The host leaves: the next person (Ben), not the bot that sits before... after them.
    expect(store.leave(code, "p1")?.hostId).toBe("p2");
    const ben = store.get(code)!;
    expect(ben.seats.map((s) => s.name)[0]).toBe("Ben");
    // The last person leaves: only a bot is left, so the room closes.
    expect(store.leave(code, "p2")).toBeUndefined();
    expect(store.get(code)).toBeUndefined();
  });

  it("the bot runner is the host, and passes to the longest-seated connected person when it goes", () => {
    const store = makeStore(undefined, { makeFloat: () => 0.1 });
    const { room } = store.create("Ana", 5, "private");
    store.join(room.code, "Ben");
    store.join(room.code, "Cy");
    store.addBot(room.code, "p1");
    expect(room.botRunner).toBe("p1");
    // The runner loses its connection: Ben, the longest-seated of the rest, takes over.
    expect(store.disconnect(room.code, "p1")?.botRunner).toBe("p2");
    // Ana comes back: Ben keeps the bots (they don't switch back).
    store.rejoin(room.code, "t1");
    expect(store.get(room.code)!.botRunner).toBe("p2");
    // Ben leaves: Ana, the longest-seated now.
    expect(store.leave(room.code, "p2")?.botRunner).toBe("p1");
    // Nobody connected: no runner, until someone is back.
    store.disconnect(room.code, "p1");
    store.disconnect(room.code, "p3");
    expect(store.get(room.code)!.botRunner).toBeUndefined();
    store.rejoin(room.code, "t3");
    expect(store.get(room.code)!.botRunner).toBe("p3");
  });

  it("removing the last bot leaves no runner; a bot is never away and never counts as connected", () => {
    const { store, code } = roomWith();
    const room = store.addBot(code, "p1");
    const botId = room.seats[2]!.id;
    expect(room.away).toEqual([]);
    store.disconnect(code, "p1");
    expect(store.allAway(code)).toBe(false);
    store.disconnect(code, "p2");
    expect(store.allAway(code)).toBe(true); // the people are all away: the bots don't keep a room open
    store.rejoin(code, "t1");
    expect(store.removeBot(code, "p1", botId).botRunner).toBeUndefined();
  });

  it("only the runner speaks for a bot, and only for a bot of the room", () => {
    const { store, code } = roomWith();
    const botId = store.addBot(code, "p1").seats[2]!.id;
    expect(store.speaker(code, "p1", undefined)).toBe("p1");
    expect(store.speaker(code, "p2", undefined)).toBe("p2");
    expect(store.speaker(code, "p1", botId)).toBe(botId);
    expectRoomError(() => store.speaker(code, "p2", botId), "not-allowed"); // not the runner
    expectRoomError(() => store.speaker(code, "p1", "p2"), "not-allowed"); // a person, not a bot
    expectRoomError(() => store.speaker(code, "p1", "ghost"), "not-allowed");
    expectRoomError(() => store.speaker(code, "p1", 7), "not-allowed");
    store.disconnect(code, "p1");
    expectRoomError(() => store.speaker(code, "p1", botId), "not-allowed"); // the old runner, late
    expect(store.speaker(code, "p2", botId)).toBe(botId);
  });

  it("the room list says how many of the players are bots", () => {
    const store = makeStore(["ABCD"], { makeFloat: () => 0.4 });
    const { room } = store.create("Ana", 4, "public");
    store.addBot(room.code, "p1");
    expect(store.list()).toEqual([{ code: "ABCD", host: "Ana", players: 2, bots: 1, maxPlayers: 4, started: false, themeId: "city" }]);
  });

  it("a restored room keeps its bots and has a runner", () => {
    const store = makeStore(undefined, { makeFloat: () => 0.2 });
    const { room, token } = store.create("Ana", 3, "private");
    store.addBot(room.code, "p1");
    const start = store.start(room.code, "p1");
    store.move(room.code, "p1", { type: "roll" });
    const backup: RoomBackup = { room: { ...room }, seatId: "p1", token, game: store.game(room.code) as unknown as GameSoFar };
    const fresh = makeStore(undefined, { makeFloat: () => 0.2 });
    const { rejoined } = fresh.restore(backup);
    expect(rejoined.room.seats.map((s) => !!s.bot)).toEqual([false, true]);
    expect(rejoined.room.botRunner).toBe("p1");
    expect(rejoined.room.away).toEqual([]);
    expect(start.seats[1]!.bot).toBe(true);
  });
});

describe("a person arriving in a room full of bots", () => {
  /** A public room for four: Ana (host), then three bots. */
  const full = () => {
    const store = makeStore(["ABCD"], { makeFloat: () => 0.2 });
    const { room } = store.create("Ana", 4, "public");
    for (let i = 0; i < 3; i++) store.addBot(room.code, "p1");
    return { store, room };
  };

  it("takes the seat of the most recently added bot, at the end of the turn order", () => {
    const { store, room } = full();
    const [, first, second, newest] = room.seats.map((s) => s.name);
    const { seat } = store.join(room.code, "Ben");
    const names = store.get(room.code)!.seats.map((s) => s.name);
    expect(names).toEqual(["Ana", first, second, "Ben"]);
    expect(names).not.toContain(newest);
    expect(seat.bot).toBeUndefined();
    expect(new Set(store.get(room.code)!.seats.map((s) => s.color)).size).toBe(4);
    expect(store.get(room.code)!.hostId).toBe("p1");
  });

  it("one person after another replaces the bots newest first, until only people are in", () => {
    const { store, room } = full();
    store.join(room.code, "Ben");
    store.join(room.code, "Cy");
    store.join(room.code, "Di");
    expect(store.get(room.code)!.seats.map((s) => !!s.bot)).toEqual([false, false, false, false]);
    expectRoomError(() => store.join(room.code, "Ed"), "full");
  });

  it("a name already in the room is refused, and no bot loses its seat for it", () => {
    const { store, room } = full();
    const before = room.seats.map((s) => s.id);
    expectRoomError(() => store.join(room.code, "ana"), "name-taken");
    expect(store.get(room.code)!.seats.map((s) => s.id)).toEqual(before);
  });

  it("a person may take the name of the bot they replace", () => {
    const { store, room } = full();
    const newest = room.seats.at(-1)!.name;
    expect(store.join(room.code, newest).seat.name).toBe(newest);
  });

  it("never once the game has started, and a room of people only is full", () => {
    const { store, room } = full();
    store.start(room.code, "p1");
    expectRoomError(() => store.join(room.code, "Ben"), "game-started");
    const people = makeStore();
    const { room: two } = people.create("Ana", 2, "public");
    people.join(two.code, "Ben");
    expectRoomError(() => people.join(two.code, "Cy"), "full");
  });
});
