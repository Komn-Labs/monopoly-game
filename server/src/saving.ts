/**
 * Keeps the open rooms in storage, so they are still there after the server
 * restarts (SPEC.md Part 2, C: "If the server restarts"). The store
 * (rooms.ts) works from memory and saves here what changed, before anyone
 * hears of it; storage is read only when the server starts.
 *
 * Saving must never stop a game. If it fails, or the day's allowance is used
 * up, the rooms go on in memory, and after a restart the browsers' own copies
 * bring the games back (`RoomStore.restore`), as they did before anything was
 * saved. What was missed is written with the next save that works.
 *
 * The limits matter: past its daily limit of written rows Cloudflare doesn't
 * start the server at all until the next day (UTC), and saved rooms that don't
 * fit in the server's memory would stop every start.
 *
 * Plain code: `Storage` is Cloudflare's when live (worker.ts), memory in the
 * tests (testing/storage.ts).
 */
import { countedFor } from "./addresses.js";
import type { ChatMessage, GameStart, Move, PlayerId, Room } from "@game/shared";
import type { Used } from "./adminApi.js";

/** Named texts that outlive the server. Writing and deleting say how many rows that cost. */
export interface Storage {
  put(key: string, value: string): number;
  delete(key: string): number;
  /** Everything stored, in order of name. */
  all(): Iterable<readonly [key: string, value: string]>;
}

/** When a room was opened and when its game began (ms); null when not known, as in a game that a browser brought back. */
export interface RoomTimes {
  openedAt: number | null;
  beganAt: number | null;
}

/** What is saved of a room besides its moves and chat. A room saved before 14.1 has no times. */
export interface SavedRoom extends Partial<RoomTimes> {
  /** Without who is away and the bot runner: after a restart nobody is connected yet. */
  room: Omit<Room, "away" | "botRunner">;
  tokens: Array<[PlayerId, string]>;
  /** How its game began; null before the start. */
  start: GameStart | null;
  /** Since when nobody has been connected to it (ms); null while someone is. */
  emptySince: number | null;
}

export interface SavedChat {
  messages: ChatMessage[];
  count: number;
}

/** A room as it was found in storage; not checked yet. */
export interface Found {
  code: string;
  saved: SavedRoom;
  chat: SavedChat | null;
  moves: Move[];
}

/** Rows written in a day (UTC) before saving stops. Cloudflare's free limit is 100,000; the rest is for deleting closed rooms. */
export const MAX_ROWS_A_DAY = 80_000;
/**
 * Of those, the most for one room, and for what the players of one internet
 * address do, in all rooms: without them one player who writes or offers trades
 * all the time stops the saving for everyone (issue #243). A long game takes
 * about 1,000. The room alone isn't enough, as there are always others.
 */
export const MAX_ROWS_A_ROOM = 5_000;
export const MAX_ROWS_AN_ADDRESS = 20_000;
/** The count itself is saved this often: a restart forgets at most this many rows. */
export const COUNT_EVERY = 100;
/**
 * The most text saved, in all rooms and in one: a longer game isn't saved
 * further. All of it is read at every start, in the server's 128 MB.
 */
export const MAX_SAVED = 15_000_000;
export const MAX_SAVED_ROOM = 2_000_000;
/** Moves are saved this many to a row: a move rewrites the last one, and closing a room deletes few. */
export const MOVES_A_ROW = 100;

const COUNT_KEY = "rows";
const day = (now: number): string => new Date(now).toISOString().slice(0, 10);
/** Numbered so that they sort in order. */
const movesKey = (code: string, part: number): string => `moves/${code}/${String(part).padStart(6, "0")}`;

const sum = (sizes: ReadonlyMap<string, number>): number => [...sizes.values()].reduce((all, size) => all + size, 0);

export class SavedRooms {
  /** What storage holds of each room, so nothing is written twice: its texts, how many moves, in how many rows, and how long each text is. */
  private readonly held = new Map<string, { room?: string; chat?: string; began?: boolean; missed?: boolean; moves: number; parts: number; sizes: Map<string, number> }>();
  /** How long all texts are together. */
  private size = 0;
  private today = "";
  private rows = 0;
  private counted = 0;
  private failing = false;
  /** Where the player is whose doing is being saved (addresses.ts); undefined: nobody's, as when a timer runs out. */
  private source: string | undefined;
  /** The rows written today for each room and for each address; a restart forgets them. */
  private readonly shares = new Map<string, number>();
  /** Hears, once for each room, that a restart would lose something of it, or that one lost it. */
  unsaved: () => void = () => {};

  constructor(
    private readonly storage: Storage,
    private readonly maxRows = MAX_ROWS_A_DAY,
    private readonly maxSize = MAX_SAVED,
    private readonly maxShares = { room: MAX_ROWS_A_ROOM, address: MAX_ROWS_AN_ADDRESS },
  ) {}

  /**
   * Every room in storage. One that is damaged is deleted, as nobody could ever
   * use it. If storage can't be read to its end there are none, and nothing is
   * deleted: a room may only look damaged because the rest of it wasn't read.
   */
  load(): Found[] {
    const rooms = new Map<string, string>();
    const chats = new Map<string, string>();
    const parts = new Map<string, string[]>();
    /** One past each game's last row of moves, even if one before it is missing. */
    const ends = new Map<string, number>();
    const sizes = new Map<string, Map<string, number>>();
    const whole = this.trying("read the saved rooms", () => {
      for (const [key, value] of this.storage.all()) {
        const [kind, code = ""] = key.split("/");
        if (kind === "room" || kind === "chat" || kind === "moves") sizes.set(code, (sizes.get(code) ?? new Map()).set(key, value.length));
        if (kind === "room") rooms.set(code, value);
        else if (kind === "chat") chats.set(code, value);
        else if (kind === "moves") {
          parts.set(code, [...(parts.get(code) ?? []), value]);
          ends.set(code, Number(key.split("/")[2]) + 1);
        }
        else if (key === COUNT_KEY) this.readCount(value);
      }
    });
    if (!whole) return [];
    const found: Found[] = [];
    for (const code of new Set([...rooms.keys(), ...chats.keys(), ...parts.keys()])) {
      const [room, chat] = [rooms.get(code), chats.get(code)];
      this.held.set(code, { room, chat, moves: 0, parts: ends.get(code) ?? 0, sizes: sizes.get(code)! });
      this.size += sum(sizes.get(code)!);
      try {
        if (room === undefined) throw new Error("only a part of it is there");
        const moves = (parts.get(code) ?? []).flatMap((part) => JSON.parse(part) as Move[]);
        found.push({ code, saved: JSON.parse(room), chat: chat === undefined ? null : JSON.parse(chat), moves });
        this.held.get(code)!.moves = moves.length;
      } catch (error) {
        console.error(`The saved room ${code} can't be read, so it is deleted:`, error);
        this.unsaved();
        this.forget(code);
      }
    }
    return found;
  }

  /** The rows written today, of those allowed. */
  get used(): Used {
    this.newDay();
    return { now: this.rows, most: this.maxRows };
  }

  /** What `run` saves counts for this address too. */
  countingFor(source: string, run: () => void): void {
    const before = this.source;
    this.source = source;
    try {
      run();
    } finally {
      this.source = before;
    }
  }

  room(code: string, saved: SavedRoom): void {
    if (this.write(code, "room", JSON.stringify(saved)) && saved.start) this.of(code).began = true;
  }

  /** The recordings are too big to save: after a restart the messages are there, without their sound. */
  chat(code: string, { messages, count }: SavedChat): boolean {
    const silent = messages.map((message) => (message.voice ? { ...message, voice: { ...message.voice, audio: null } } : message));
    return this.write(code, "chat", JSON.stringify({ messages: silent, count }));
  }

  /** Saves the moves that aren't yet, once the room's own row says how the game began: they are no use without. */
  moves(code: string, moves: readonly Move[]): void {
    const held = this.of(code);
    if (!held.began) return;
    while (held.moves < moves.length) {
      const part = Math.floor(held.moves / MOVES_A_ROW);
      const upTo = Math.min(moves.length, (part + 1) * MOVES_A_ROW);
      if (!this.put(code, movesKey(code, part), JSON.stringify(moves.slice(part * MOVES_A_ROW, upTo)))) return;
      held.moves = upTo;
      held.parts = part + 1;
    }
  }

  /** The room is closed: nothing of it stays. */
  forget(code: string): void {
    const held = this.held.get(code);
    if (!held) return;
    this.held.delete(code);
    this.size -= sum(held.sizes);
    this.trying(`delete the saved room ${code}`, () => {
      // The room's own row last: without it, what a failure leaves behind is deleted at the next start.
      for (let part = 0; part < held.parts; part++) this.count(this.storage.delete(movesKey(code, part)), code);
      if (held.chat !== undefined) this.count(this.storage.delete(`chat/${code}`), code);
      if (held.room !== undefined) this.count(this.storage.delete(`room/${code}`), code);
    });
  }

  private of(code: string) {
    let held = this.held.get(code);
    if (!held) this.held.set(code, (held = { moves: 0, parts: 0, sizes: new Map() }));
    return held;
  }

  /** Whether storage has it now. */
  private write(code: string, kind: "room" | "chat", text: string): boolean {
    const held = this.of(code);
    if (held[kind] !== text && this.put(code, `${kind}/${code}`, text)) held[kind] = text;
    return held[kind] === text;
  }

  /** The shares that rows written now count for, with the most each may have. */
  private sharesOf(code: string): Array<[name: string, most: number]> {
    const theirs = this.source === undefined ? [] : countedFor(this.source).map(({ name, times }): [string, number] => [`address ${name}`, this.maxShares.address * times]);
    return [[`room ${code}`, this.maxShares.room], ...theirs];
  }

  /** Whether it was written: not when the day's allowance or a share of it is used up, there is no space for it, or storage fails. */
  private put(code: string, key: string, value: string): boolean {
    const done = this.tryPut(code, key, value);
    const held = this.of(code);
    if (!done && !held.missed) {
      held.missed = true;
      this.unsaved();
    }
    return done;
  }

  private tryPut(code: string, key: string, value: string): boolean {
    this.newDay();
    if (this.rows >= this.maxRows) return false;
    if (this.sharesOf(code).some(([name, most]) => (this.shares.get(name) ?? 0) >= most)) return false;
    const { sizes } = this.of(code);
    const more = value.length - (sizes.get(key) ?? 0);
    if (this.size + more > this.maxSize || sum(sizes) + more > MAX_SAVED_ROOM) return false;
    const done = this.trying("save a room", () => {
      const rows = this.storage.put(key, value);
      sizes.set(key, value.length);
      this.size += more;
      this.count(rows, code);
    });
    if (done && this.rows >= this.maxRows) console.warn(`${this.rows} rows written today: rooms aren't saved until tomorrow (UTC)`);
    return done;
  }

  private trying(what: string, run: () => void): boolean {
    try {
      run();
      this.failing = false;
      return true;
    } catch (error) {
      // Once, not for every move of every game.
      if (!this.failing) console.error(`Couldn't ${what}:`, error);
      this.failing = true;
      return false;
    }
  }

  private newDay(): void {
    const today = day(Date.now());
    if (today === this.today) return;
    this.today = today;
    this.rows = 0;
    this.counted = 0;
    this.shares.clear();
  }

  private count(rows: number, code: string): void {
    this.newDay();
    this.rows += rows;
    for (const [name, most] of this.sharesOf(code)) {
      const before = this.shares.get(name) ?? 0;
      this.shares.set(name, before + rows);
      // Which room or address isn't said: logs hold nothing about players.
      if (before < most && before + rows >= most) console.warn(`One ${name.split(" ")[0]} used its share of the day's rows (${most}): what it changes isn't saved until tomorrow (UTC)`);
    }
    if (this.rows - this.counted < COUNT_EVERY) return;
    this.counted = this.rows;
    this.rows += this.storage.put(COUNT_KEY, JSON.stringify({ day: this.today, rows: this.rows }));
  }

  private readCount(value: string): void {
    this.newDay();
    try {
      const saved = JSON.parse(value) as { day: string; rows: number };
      if (saved.day !== this.today || !Number.isFinite(saved.rows)) return;
      this.counted = saved.rows;
      // As many as may have been written since it was saved.
      this.rows = saved.rows + COUNT_EVERY - 1;
    } catch {
      // Counting begins again.
    }
  }
}
