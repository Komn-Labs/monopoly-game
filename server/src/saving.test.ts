import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameAction, Move } from "@game/shared";
import { WIDE, sourceOf } from "./addresses.js";
import { RoomError, RoomStore, type RoomStoreOptions, type Seated } from "./rooms.js";
import { COUNT_EVERY, MAX_ROWS_AN_ADDRESS, MAX_ROWS_A_DAY, MAX_ROWS_A_ROOM, MAX_SAVED_ROOM, MOVES_A_ROW, SavedRooms } from "./saving.js";
import { Signer } from "./signing.js";
import { MemoryStorage } from "./testing/storage.js";

const HOUR = 3_600_000;
const EMPTY_MS = 600_000;
const ROLL: GameAction = { type: "roll" };

let storage: MemoryStorage;
let problems: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 12) });
  storage = new MemoryStorage();
  problems = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A server that starts: a store with what storage holds. */
function start(options: RoomStoreOptions & { maxRows?: number; maxSize?: number; shares?: { room: number; address: number } } = {}): RoomStore {
  const store = new RoomStore({ saved: new SavedRooms(storage, options.maxRows, options.maxSize, options.shares), ...options });
  store.loadSaved(EMPTY_MS);
  return store;
}

/** Does something as a player at this address. */
function from<T>(store: RoomStore, address: string, run: () => T): T {
  let result!: T;
  store.countingFor(address, () => void (result = run()));
  return result;
}

/** The names of what is saved, but for the count of rows. */
const rooms = () => [...storage.texts.keys()].filter((key) => key !== "rows");

/** All a player can see or use of a room, but for who is connected. */
function seen(store: RoomStore, code: string, tokens: readonly string[]) {
  const room = store.get(code);
  if (!room) return null;
  const { away: _away, botRunner: _runner, ...rest } = room;
  const seats = tokens.map((token) => {
    const wasAway = [...room.away];
    try {
      return store.rejoin(code, token).seatId;
    } catch {
      return null;
    } finally {
      for (const id of wasAway) store.disconnect(code, id);
    }
  });
  return structuredClone({ rest, seats, game: store.game(code), state: store.followed(code)?.state, chat: store.chatHistory(code) });
}

/** A room of three with a game of `moves` moves. */
function playing(store: RoomStore, moves: number): { code: string; seats: Seated[] } {
  const ana = store.create("Ana", 4, "private");
  const { code } = ana.room;
  const seats = [ana, store.join(code, "Ben"), store.join(code, "Cy")];
  store.start(code, ana.seat.id);
  for (let i = 0; i < moves; i++) store.move(code, seats[i % 3]!.seat.id, ROLL);
  return { code, seats };
}

describe("a restart of the server", () => {
  it("changes nothing of a room, after each thing that can happen to it", () => {
    const store = start({ signer: new Signer("a-long-secret-key-for-tests") });
    const ana = store.create("Ana", 5, "public");
    const { code } = ana.room;
    const tokens = [ana.token];
    let ben!: Seated;
    let bot!: string;
    const steps: Record<string, () => unknown> = {
      create: () => {},
      join: () => tokens.push((ben = store.join(code, "Ben")).token, store.join(code, "Cy").token),
      setColor: () => store.setColor(code, ben.seat.id, "#ec4899"),
      changeSettings: () => store.changeSettings(code, ana.seat.id, { startingCash: 2000, maxPlayers: 6 }),
      addBot: () => (bot = store.addBot(code, ana.seat.id).seats.at(-1)!.id),
      removeBot: () => (store.addBot(code, ana.seat.id), store.removeBot(code, ana.seat.id, bot)),
      chat: () => store.chat(code, ben.seat.id, "hello"),
      disconnect: () => store.disconnect(code, ben.seat.id),
      leave: () => store.leave(code, ana.seat.id),
      start: () => store.start(code, ben.seat.id),
      move: () => store.move(code, ben.seat.id, ROLL),
      serverMove: () => store.serverMove(code, { type: "removePlayer", playerId: ben.seat.id, reason: "idle" }),
      rehost: () => expect(store.rehost(code)).toBeDefined(),
      chatAgain: () => store.chat(code, ben.seat.id, "bye"),
    };
    for (const [step, run] of Object.entries(steps)) {
      run();
      // From a copy of what is saved right now: looking at a store (`seen`) makes it save.
      const stopped = new MemoryStorage();
      for (const [key, value] of storage.texts) stopped.texts.set(key, value);
      const again = new RoomStore({ saved: new SavedRooms(stopped), signer: new Signer("a-long-secret-key-for-tests") });
      again.loadSaved(EMPTY_MS);
      const now = seen(store, code, tokens);
      expect(now, step).not.toBeNull();
      expect(seen(again, code, tokens), step).toEqual(now);
    }
    expect(problems).not.toHaveBeenCalled();
  });

  it("finds everyone away, and nobody running the bots, until they are back", () => {
    const store = start();
    const ana = store.create("Ana", 4, "public");
    store.addBot(ana.room.code, ana.seat.id);
    const again = start();
    expect(again.get(ana.room.code)).toMatchObject({ away: [ana.seat.id] });
    expect(again.get(ana.room.code)!.botRunner).toBeUndefined();
    expect(again.rejoin(ana.room.code, ana.token).room).toMatchObject({ away: [], botRunner: ana.seat.id });
  });

  it("keeps a long game whole, and writes one row for a move", () => {
    const store = start();
    const { code, seats } = playing(store, MOVES_A_ROW * 2 + 5);
    const rows = storage.rows;
    store.move(code, seats[0]!.seat.id, ROLL);
    expect(storage.rows).toBe(rows + 1);
    const again = start();
    expect(again.game(code)).toEqual(store.game(code));
    // And goes on from there.
    again.move(code, seats[1]!.seat.id, ROLL);
    expect(start().game(code)).toEqual(again.game(code));
  });

  it("writes nothing when nothing worth saving changed", () => {
    const store = start();
    const { code, seats } = playing(store, 1);
    const rows = storage.rows;
    store.disconnect(code, seats[1]!.seat.id);
    store.rejoin(code, seats[1]!.token);
    expect(storage.rows).toBe(rows);
  });

  it("keeps the messages, but no recordings", () => {
    const store = start();
    const ana = store.create("Ana", 4, "public");
    store.chat(ana.room.code, ana.seat.id, "hi");
    const said = store.chatVoice(ana.room.code, ana.seat.id, { audio: Buffer.alloc(5000), mime: "audio/webm", ms: 900 });
    expect(said.voice!.audio).not.toBeNull();
    const again = start();
    expect(again.chatHistory(ana.room.code).map((m) => [m.id, m.text, m.voice?.audio])).toEqual([[1, "hi", undefined], [2, "", null]]);
    expect(again.chat(ana.room.code, ana.seat.id, "still here").id).toBe(3);
  });

  it("finds nothing of a closed room", () => {
    const store = start();
    const { code } = playing(store, MOVES_A_ROW + 1);
    store.chat(code, store.get(code)!.hostId, "bye");
    const last = store.create("Di", 2, "public");
    store.close(code);
    store.leave(last.room.code, last.seat.id);
    expect(rooms()).toEqual([]);
  });

  it("closes a room nobody had been connected to for long, but not one somebody was", () => {
    const store = start();
    const [empty, back, quiet] = ["Ana", "Ben", "Cy"].map((name) => store.create(name, 4, "public"));
    for (const { room, seat } of [empty!, back!]) store.disconnect(room.code, seat.id);
    store.rejoin(back!.room.code, back!.token);
    vi.advanceTimersByTime(EMPTY_MS);
    const again = start();
    expect(again.get(empty!.room.code)).toBeUndefined();
    expect(again.get(back!.room.code)).toBeDefined();
    expect(again.get(quiet!.room.code)).toBeDefined();
    // They are empty since that start, however often it starts again: a later one closes them.
    vi.advanceTimersByTime(EMPTY_MS / 2);
    expect(start().size).toBe(2);
    vi.advanceTimersByTime(EMPTY_MS / 2);
    expect(start().size).toBe(0);
    expect(rooms()).toEqual([]);
  });

  it("deletes what can't be used, and opens the rest", () => {
    const store = start();
    const good = store.create("Ana", 4, "public").room.code;
    const damage: Array<(code: string) => void> = [
      (code) => storage.texts.set(`room/${code}`, "{"),
      (code) => storage.texts.set(`room/${code}`, "null"),
      (code) => storage.texts.set(`room/${code}`, storage.texts.get(`room/${code}`)!.replace(/"hostId":"[^"]+"/, '"hostId":"x"')),
      (code) => storage.texts.set(`room/${code}`, storage.texts.get(`room/${code}`)!.replace('"seed"', '"seeds"')),
      (code) => storage.texts.set(`room/${code}`, storage.texts.get(`room/${code}`)!.replace(/"start":\{.*\},"emptySince"/, '"start":null,"emptySince"')),
      (code) => storage.texts.delete(`room/${code}`),
      (code) => storage.texts.delete(`moves/${code}/000000`),
      (code) => storage.texts.set(`moves/${code}/000001`, "[7]"),
    ];
    for (const harm of damage) harm(playing(store, MOVES_A_ROW + 1).code);
    storage.texts.set("something/else", "?");
    const again = start();
    expect(again.list().map((room) => room.code)).toEqual([good]);
    expect(again.size).toBe(1);
    expect(rooms().sort()).toEqual([`room/${good}`, "something/else"]);
    expect(problems).toHaveBeenCalledTimes(damage.length);
  });
});

describe("when saving isn't possible", () => {
  it("games go on, and what was missed is saved once it is", () => {
    const store = start();
    const { code, seats } = playing(store, 3);
    storage.broken = true;
    for (let i = 0; i < MOVES_A_ROW * 2; i++) store.move(code, seats[0]!.seat.id, ROLL);
    store.chat(code, seats[0]!.seat.id, "hello?");
    expect(problems).toHaveBeenCalledOnce();
    expect(start().game(code)!.moves).toHaveLength(3);
    storage.broken = false;
    store.move(code, seats[0]!.seat.id, ROLL);
    expect(start().game(code)).toEqual(store.game(code));
  });

  it("starts without the saved rooms if storage can't even be read", () => {
    vi.spyOn(storage, "all").mockImplementation(() => {
      throw new Error("No storage today");
    });
    expect(start().create("Ana", 4, "public").room.code).toBeTruthy();
  });

  it("deletes nothing if reading breaks off: the rooms are there at the next start", () => {
    const store = start();
    const { code } = playing(store, 5);
    store.chat(code, store.get(code)!.hostId, "hello");
    const saved = [...storage.texts];
    vi.spyOn(storage, "all").mockImplementationOnce((): never => {
      const partly = function* () {
        yield* saved.filter(([key]) => !key.startsWith("room/"));
        throw new Error("Storage went away");
      };
      return partly() as never;
    });
    expect(start().size).toBe(0);
    expect([...storage.texts]).toEqual(saved);
    expect(start().game(code)).toEqual(store.game(code));
  });

  it("never takes a game back: a browser with more moves is asked for its copy, which goes on from there", () => {
    const signer = new Signer("a-long-secret-key-for-tests");
    const store = start({ signer });
    const { code, seats } = playing(store, 3);
    storage.broken = true;
    const added: Move[] = [1, 2].map(() => store.move(code, seats[0]!.seat.id, ROLL));
    storage.broken = false;
    const again = start({ signer });
    const [ana, ben] = seats;
    const refusal = (() => {
      try {
        again.rejoin(code, ana!.token, 5);
      } catch (error) {
        return error;
      }
    })();
    expect(refusal).toBeInstanceOf(RoomError);
    expect(refusal).toMatchObject({ reason: "not-found" });
    const game = { start: store.game(code)!.start, moves: [...store.game(code)!.moves] };
    expect(again.restore({ room: ana!.room, seatId: ana!.seat.id, token: ana!.token, game }).added).toEqual(added);
    expect(again.rejoin(code, ben!.token, 5).game).toEqual(game);
    expect(start({ signer }).game(code)).toEqual(game);
  });

  it("brings back a game that was saved only before it began", () => {
    const store = start();
    const ana = store.create("Ana", 4, "public");
    const { code } = ana.room;
    const ben = store.join(code, "Ben");
    storage.broken = true;
    store.start(code, ana.seat.id);
    const move = store.move(code, ana.seat.id, ROLL);
    const game = { start: store.game(code)!.start, moves: [move] };
    storage.broken = false;
    // Also when the server is full: the game takes the place of its own lobby.
    const again = start({ maxRooms: 1 });
    expect(() => again.rejoin(code, ben.token, 1)).toThrow(RoomError);
    const mayNot = () => {
      throw new RoomError("server-busy", "too many rooms from here");
    };
    expect(again.restore({ room: { ...ben.room, started: true }, seatId: ben.seat.id, token: ben.token, game }, mayNot).rejoined.game).toEqual(game);
    expect(start().game(code)).toEqual(game);
  });
});

describe("the day's allowance of rows", () => {
  it("stops the saving in time, even over restarts, still deletes closed rooms, and is new the next day", () => {
    const maxRows = COUNT_EVERY * 15;
    let store = start({ maxRows });
    const { code, seats } = playing(store, 0);
    for (let i = 0; i < maxRows * 2; i++) {
      if (i % 700 === 699) {
        // A restart: the browser brings back what wasn't saved.
        const game = { start: store.game(code)!.start, moves: [...store.game(code)!.moves] };
        store = start({ maxRows });
        store.restore({ room: seats[0]!.room, seatId: seats[0]!.seat.id, token: seats[0]!.token, game });
      }
      store.move(code, seats[0]!.seat.id, ROLL);
    }
    expect(storage.rows).toBeLessThan(maxRows + 10);
    expect(storage.rows).toBeGreaterThan(maxRows - COUNT_EVERY * 6);
    const rows = storage.rows;
    const other = store.create("Di", 2, "public");
    expect(storage.texts.has(`room/${other.room.code}`)).toBe(false);
    expect(storage.rows).toBe(rows);

    vi.advanceTimersByTime(12 * HOUR);
    store.move(code, seats[0]!.seat.id, ROLL);
    expect(start({ maxRows }).game(code)).toEqual(store.game(code));
  });

  it("lets closed rooms be deleted when it is used up", () => {
    const store = start({ maxRows: 6 });
    const { code } = playing(store, 20);
    expect(storage.texts.size).toBeGreaterThan(1);
    store.close(code);
    expect(rooms()).toEqual([]);
  });
});

describe("each room's share of the day's rows", () => {
  const isSaved = (code: string) => storage.texts.has(`room/${code}`);

  it("one that writes all day long doesn't stop the saving of the others, and is saved again the next day", () => {
    const store = start();
    const eve = store.create("Eve", 2, "private");
    const say = (text: string) => store.chat(eve.room.code, eve.seat.id, text);
    for (let i = 0; i < MAX_ROWS_A_DAY + 10; i++) say(`line ${i}`);
    expect(storage.rows).toBeLessThan(MAX_ROWS_A_ROOM + MAX_ROWS_A_ROOM / COUNT_EVERY + 10);
    // What isn't saved goes on in memory.
    expect(store.chatHistory(eve.room.code).at(-1)!.text).toBe(`line ${MAX_ROWS_A_DAY + 9}`);
    expect(isSaved(store.create("Ana", 2, "private").room.code)).toBe(true);
    vi.advanceTimersByTime(12 * HOUR);
    say("the next day");
    expect(storage.texts.get(`chat/${eve.room.code}`)).toContain("the next day");
  });

  it("rooms opened and closed again and again count together for the address that did it", () => {
    const store = start();
    const open = (name: string, address: string) => from(store, address, () => store.create(name, 2, "private"));
    for (let i = 0; i < MAX_ROWS_AN_ADDRESS; i++) {
      const eve = open("Eve", "eve's address");
      from(store, "eve's address", () => store.leave(eve.room.code, eve.seat.id));
    }
    expect(storage.rows).toBeLessThan(MAX_ROWS_AN_ADDRESS + MAX_ROWS_AN_ADDRESS / COUNT_EVERY + 10);
    expect(isSaved(open("Eve", "eve's address").room.code)).toBe(false);
    expect(isSaved(open("Ana", "ana's address").room.code)).toBe(true);
    // Nothing is left of the closed ones.
    expect(rooms()).toHaveLength(1);
  });

  it("a guest who writes in everyone's rooms uses up only their own share, and what they said is saved with the next thing another does", () => {
    const store = start({ shares: { room: 1_000, address: 50 } });
    const hosts = Array.from({ length: 10 }, (_, i) => from(store, `host ${i}`, () => store.create("Host", 3, "public")));
    const eves = hosts.map(({ room }) => from(store, "eve", () => store.join(room.code, "Eve")));
    const before = storage.rows;
    for (let i = 0; i < 30; i++) for (const eve of eves) from(store, "eve", () => store.chat(eve.room.code, eve.seat.id, `line ${i}`));
    expect(storage.rows - before).toBeLessThanOrEqual(50);
    const { room, seat } = hosts[0]!;
    from(store, "host 0", () => store.setColor(room.code, seat.id, "#ec4899"));
    expect(start().chatHistory(room.code)).toEqual(store.chatHistory(room.code));
    expect(start().chatHistory(room.code)).toHaveLength(30);
  });

  it("moves count too: past it they go on in memory, and the game that is saved stays whole", () => {
    const store = start({ shares: { room: 30, address: 1_000 } });
    const { code } = playing(store, 100);
    expect(storage.rows).toBeLessThanOrEqual(31);
    expect(store.game(code)!.moves).toHaveLength(100);
    const { moves } = start().game(code)!;
    expect(moves.length).toBeGreaterThan(15);
    expect(moves).toEqual(store.game(code)!.moves.slice(0, moves.length));
  });

  it("an address has its share again the next day", () => {
    const store = start({ shares: { room: 1_000, address: 20 } });
    const create = () => from(store, "here", () => store.create("Eve", 2, "private")).room.code;
    while (isSaved(create()));
    expect(isSaved(create())).toBe(false);
    vi.advanceTimersByTime(12 * HOUR);
    expect(isSaved(create())).toBe(true);
  });

  it("what one player's request makes happen to another's counts for the one who asked", () => {
    const store = start({ shares: { room: 1_000, address: 1 } });
    from(store, "here", () => {
      from(store, "elsewhere", () => store.create("Ana", 2, "private"));
      expect(isSaved(store.create("Eve", 2, "private").room.code)).toBe(true);
      expect(isSaved(store.create("Eve", 2, "private").room.code)).toBe(false);
    });
    expect(isSaved(store.create("Nobody", 2, "private").room.code)).toBe(true);
  });

  it("many networks of one IPv6 customer share what a wide network may use", () => {
    const store = start({ shares: { room: 1_000, address: 10 } });
    const saves = (address: string) => isSaved(from(store, sourceOf(address), () => store.create("Eve", 2, "private")).room.code);
    expect(Array.from({ length: 50 }, (_, i) => saves(`2001:db8:12:${(i * 256).toString(16)}::1`)).filter(Boolean)).toHaveLength(10 * WIDE);
    expect(saves("2001:db8:13::1")).toBe(true);
  });

  describe("what wasn't saved is saved with the next change once there is room, so a restart loses nothing", () => {
    const comesBack = (store: RoomStore, code: string) => {
      const again = start();
      expect(problems).not.toHaveBeenCalled();
      expect(again.game(code)).toEqual(store.game(code));
      expect(again.chatHistory(code)).toEqual(store.chatHistory(code));
      return again;
    };

    it("how the game began", () => {
      const store = start({ shares: { room: 20, address: 1_000 } });
      const ana = store.create("Ana", 4, "private");
      const { code } = ana.room;
      store.join(code, "Ben");
      for (let i = 0; i < 30; i++) store.chat(code, ana.seat.id, `line ${i}`);
      store.start(code, ana.seat.id);
      vi.advanceTimersByTime(13 * HOUR);
      // The messages too, though nobody writes one more.
      store.move(code, ana.seat.id, ROLL);
      comesBack(store, code);
    });

    it("the whole room, by a move or a message", () => {
      for (const byMove of [true, false]) {
        const store = start({ shares: { room: 1_000, address: 5 } });
        const { ana, code } = from(store, "here", () => {
          while (isSaved(store.create("Eve", 2, "private").room.code));
          const ana = store.create("Ana", 4, "private");
          store.join(ana.room.code, "Ben");
          store.start(ana.room.code, ana.seat.id);
          return { ana, code: ana.room.code };
        });
        expect(isSaved(code)).toBe(false);
        vi.advanceTimersByTime(24 * HOUR);
        if (byMove) store.move(code, ana.seat.id, ROLL);
        else store.chat(code, ana.seat.id, "hello");
        comesBack(store, code);
      }
    });

    it("the moves only once how the game began is there: without it they would be no use", () => {
      const lobby = (store: RoomStore) => {
        const ana = store.create("Ana", 4, "private");
        store.join(ana.room.code, "Ben");
        return ana;
      };
      const size = () => [...storage.texts.values()].reduce((all, text) => all + text.length, 0);
      lobby(start());
      // Space for a move, but not for how the game began.
      const store = start({ maxSize: 2 * size() + 300 });
      const ana = lobby(store);
      const { code } = ana.room;
      store.start(code, ana.seat.id);
      store.move(code, ana.seat.id, ROLL);
      expect(JSON.stringify(store.game(code)!.moves).length).toBeLessThan(200);
      expect(rooms().filter((key) => key.includes(code))).toEqual([`room/${code}`]);
      expect(start().get(code)).toMatchObject({ started: false });
      expect(problems).not.toHaveBeenCalled();
    });

    it("that somebody is there again", () => {
      const store = start({ shares: { room: 9, address: 1_000 } });
      const { code, seats } = playing(store, 3);
      for (const { seat } of seats) store.disconnect(code, seat.id);
      expect(JSON.parse(storage.texts.get(`room/${code}`)!).emptySince).not.toBeNull();
      for (const { token } of seats) store.rejoin(code, token);
      vi.advanceTimersByTime(13 * HOUR);
      store.move(code, seats[0]!.seat.id, ROLL);
      comesBack(store, code);
    });
  });

  it("a game whose beginning wasn't saved is opened from the copy of whoever is back first, also one who joined after the last save", () => {
    const signer = new Signer("a-long-secret-key-for-tests");
    const store = start({ signer, shares: { room: 20, address: 1_000 } });
    const ana = store.create("Ana", 4, "public");
    const { code } = ana.room;
    for (let i = 0; i < 30; i++) store.chat(code, ana.seat.id, `line ${i}`);
    const cy = store.join(code, "Cy");
    store.start(code, ana.seat.id);
    store.move(code, ana.seat.id, ROLL);
    const copy = (seated: Seated) => structuredClone({ room: store.get(code)!, seatId: seated.seat.id, token: seated.token, game: store.game(code)! }) as never;
    const again = start({ signer });
    expect(again.get(code)).toMatchObject({ started: false, seats: [{ name: "Ana" }] });
    // Another room that got the same code is left alone.
    const elsewhere = new MemoryStorage();
    new RoomStore({ signer, makeCode: () => code, saved: new SavedRooms(elsewhere) }).create("Zed", 4, "public");
    const other = new RoomStore({ signer, saved: new SavedRooms(elsewhere) });
    other.loadSaved(EMPTY_MS);
    expect(() => other.restore(copy(cy))).toThrow(/another room has its code/);
    expect(other.get(code)!.seats.map((seat) => seat.name)).toEqual(["Zed"]);

    expect(again.restore(copy(cy))).toMatchObject({ opened: true, rejoined: { seatId: cy.seat.id } });
    expect(again.restore(copy(ana))).toMatchObject({ opened: false, rejoined: { seatId: ana.seat.id } });
    expect(again.game(code)).toEqual(store.game(code));
  });

  it("is enough for a very long game", () => {
    const store = start();
    const { code } = playing(store, MAX_ROWS_A_ROOM - 500);
    expect(start().game(code)).toEqual(store.game(code));
  });
});

describe("the space for saved rooms", () => {
  it("a move is kept with only the fields it has, so nobody can fill it with others", () => {
    const store = start();
    const { code, seats } = playing(store, 0);
    const junk = "x".repeat(5000);
    const side = { cash: 1, tiles: [3], jailCards: 0 };
    const offer = { type: "offerTrade", to: seats[1]!.seat.id, give: side, get: side } as const;
    store.move(code, seats[0]!.seat.id, { ...offer, give: { ...side, junk }, junk });
    expect(store.game(code)!.moves[0]!.action).toEqual(offer);
    expect(() => store.move(code, seats[0]!.seat.id, { ...offer, to: junk })).toThrow(RoomError);
    expect([...storage.texts.values()].join("")).not.toContain("xxx");
  });

  it("is limited: what doesn't fit isn't saved, and a closed room makes space", () => {
    const store = start({ maxSize: 30_000 });
    const other = store.create("Di", 2, "public").room.code;
    const full = playing(store, MOVES_A_ROW * 3);
    const used = () => [...storage.texts].filter(([key]) => key !== "rows").reduce((all, [, text]) => all + text.length, 0);
    for (let i = 0; i < 300; i++) store.move(full.code, full.seats[0]!.seat.id, ROLL);
    expect(used()).toBeLessThanOrEqual(30_000);
    expect(used()).toBeGreaterThan(20_000);
    expect(store.game(full.code)!.moves).toHaveLength(600);

    // The next start counts what is there, and refuses the same way.
    const again = start({ maxSize: 30_000 });
    const before = used();
    const { moves } = again.game(full.code)!;
    expect(moves.length).toBeLessThan(600);
    for (let i = 0; i < 200; i++) again.move(full.code, full.seats[0]!.seat.id, ROLL);
    expect(used()).toBeLessThanOrEqual(30_000);
    expect(used()).toBeGreaterThanOrEqual(before);
    again.close(full.code);
    const small = playing(again, 50).code;
    expect(start().game(small)!.moves).toHaveLength(50);
    expect(start().get(other)).toBeDefined();
  });

  it("one endless game can't take it all", () => {
    const saved = new SavedRooms(storage);
    saved.room("AAAA", { room: {} as never, tokens: [], start: {} as never, emptySince: null });
    const moves = Array.from({ length: 2000 }, (_, i): Move => ({ seq: i + 1, playerId: "p".repeat(3000), action: ROLL, random: 1 }));
    saved.moves("AAAA", moves);
    const used = [...storage.texts.values()].reduce((all, text) => all + text.length, 0);
    expect(used).toBeLessThanOrEqual(MAX_SAVED_ROOM);
    expect(used).toBeGreaterThan(MAX_SAVED_ROOM / 2);
  });
});
