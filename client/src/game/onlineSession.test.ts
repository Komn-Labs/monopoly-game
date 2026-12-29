import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, applyMove, startOnlineGame, type ErrorCode, type GameSoFar, type GameStart, type Move, type Rejoined, type Reply } from "@game/shared";
import {
  SESSION_KEY,
  clearSession,
  loadSession,
  missedMoves,
  replay,
  COPY_TRIES,
  restoreAfter,
  saveSession,
  sendCopy,
  COPY_AGAIN_MS,
  type Session,
  type SessionStorage,
} from "./onlineSession.js";

const start: GameStart = {
  seats: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  settings: {},
  seed: "room",
};

/** A plain storage, as `sessionStorage` behaves. */
function memory(): SessionStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const { maxPlayers: _size, ...rules } = DEFAULT_SETTINGS;
const session = (game: GameSoFar | null = null): Session => ({
  room: { code: "KXBWQZ", visibility: "private", maxPlayers: 2, seats: start.seats, hostId: "a", settings: rules, started: game !== null, away: [] },
  seatId: "b",
  token: "secret",
  game,
});

/** Moves as the server numbers them: Ann rolls, Bob tries to roll out of turn (refused), Ann buys and ends her turn, Bob rolls. */
const moves: Move[] = [
  { seq: 1, playerId: "a", action: { type: "roll" }, random: 11 },
  { seq: 2, playerId: "b", action: { type: "roll" }, random: 12 },
  { seq: 3, playerId: "a", action: { type: "buy" }, random: 13 },
  { seq: 4, playerId: "a", action: { type: "endTurn" }, random: 14 },
  { seq: 5, playerId: "b", action: { type: "roll" }, random: 15 },
];

describe("the session kept in this tab", () => {
  it("is saved and read back", () => {
    const storage = memory();
    expect(loadSession(storage)).toBeNull();
    saveSession(storage, session({ start, moves }));
    expect(loadSession(storage)).toEqual(session({ start, moves }));
    clearSession(storage);
    expect(loadSession(storage)).toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["not a session", JSON.stringify({ hello: 1 })],
    ["no token", JSON.stringify({ ...session(), token: 5 })],
    ["a broken game", JSON.stringify({ ...session(), game: { start } })],
  ])("is ignored when it is %s", (_name, raw) => {
    const storage = memory();
    storage.setItem(SESSION_KEY, raw);
    expect(loadSession(storage)).toBeNull();
  });

  it("a full or blocked storage doesn't stop the game", () => {
    const full: SessionStorage = {
      ...memory(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => saveSession(full, session())).not.toThrow();
  });
});

describe("after the server refuses the token", () => {
  it("sends the game's copy when the server doesn't know the room or the token (it restarted)", () => {
    expect(restoreAfter("not-found", session({ start, moves }))).toBe(true);
    // Another browser opened the room again first, so the room is known but this token isn't yet.
    expect(restoreAfter("not-in-room", session({ start, moves }))).toBe(true);
  });

  it("gives up before the game starts, or for any other refusal", () => {
    expect(restoreAfter("not-found", session())).toBe(false);
    expect(restoreAfter("not-in-room", session())).toBe(false);
    expect(restoreAfter("server-error", session({ start, moves }))).toBe(false);
  });
});

describe("sending this tab's copy of the game", () => {
  const refused = (code: ErrorCode): Reply<Rejoined> => ({ ok: false, error: { code, message: code } });
  const taken = { ok: true } as Reply<Rejoined>;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  /** Sends it with these answers, one for each try; how often it was sent and had to wait, and how long it took. */
  async function sending(answers: Reply<Rejoined>[], over = new AbortController().signal) {
    let sent = 0;
    let waited = 0;
    const began = Date.now();
    const answer = sendCopy(async () => answers[Math.min(sent++, answers.length - 1)]!, over, () => void waited++).then((reply) => ({ reply, ms: Date.now() - began }));
    await vi.advanceTimersByTimeAsync(COPY_TRIES * COPY_AGAIN_MS);
    return { ...(await answer), sent, waited };
  }

  it("waits and sends it again while the server is full or busy, so nobody loses their seat", async () => {
    expect(await sending([refused("too-fast"), refused("server-busy"), taken])).toEqual({ reply: taken, sent: 3, waited: 2, ms: 2 * COPY_AGAIN_MS });
  });

  it("takes any other answer as it is, and doesn't try for ever", async () => {
    expect(await sending([taken])).toEqual({ reply: taken, sent: 1, waited: 0, ms: 0 });
    expect(await sending([refused("bad-copy")])).toEqual({ reply: refused("bad-copy"), sent: 1, waited: 0, ms: 0 });
    expect(await sending([refused("server-busy")])).toMatchObject({ reply: refused("server-busy"), sent: COPY_TRIES });
  });

  it("stops at once when the player left meanwhile, or the connection went: before the answer, or during the wait", async () => {
    const left = new AbortController();
    left.abort();
    expect(await sending([taken], left.signal)).toEqual({ reply: null, sent: 1, waited: 0, ms: 0 });
    const leaving = new AbortController();
    setTimeout(() => leaving.abort(), 100);
    expect(await sending([refused("too-fast"), taken], leaving.signal)).toEqual({ reply: null, sent: 1, waited: 1, ms: 100 });
  });
});

describe("replaying a game to come back to it", () => {
  it("gives the same game as applying each move as it arrived, refused moves included", () => {
    let state = startOnlineGame(start);
    for (const move of moves) {
      const result = applyMove(state, move);
      if (result.ok) state = result.state;
    }
    const { truth, log } = replay({ start, moves }, "b");
    expect(truth).toEqual({ state, seq: 5 });
    // The log tells the whole game, newest first, with numbered entries.
    expect(log.length).toBeGreaterThan(3);
    expect(log.at(-1)!.turn).toBe(1);
    expect(log.map((entry) => entry.id)).toEqual(log.map((_, i) => log.length - i));
    expect(log.some((entry) => entry.text.includes("Ann bought"))).toBe(true);
    expect(log[0]!.text).toMatch(/^Bob/);
  });

  it("of a game with no moves yet is the start", () => {
    const { truth, log } = replay({ start, moves: [] }, "a");
    expect(truth).toEqual({ state: startOnlineGame(start), seq: 0 });
    expect(log).toHaveLength(1);
  });

  it("refuses a game with a move missing", () => {
    expect(() => replay({ start, moves: [moves[0]!, moves[2]!] }, "a")).toThrow(/Move 3 arrived after move 1/);
  });
});

describe("the moves a browser missed", () => {
  it("are those after the last it had, each with what happened and the game it led to; a refused one is none", () => {
    const missed = missedMoves({ start, moves: moves.slice(0, 1) }, { start, moves }, "b");
    expect(missed).toHaveLength(3);
    expect(missed[0]!.events.map((event) => event.type)).toContain("bought");
    expect(missed.at(-1)!.after).toEqual(replay({ start, moves }, "b").truth.state);
  });

  it("are none without a game before, with the same game, or with moves that don't follow", () => {
    expect(missedMoves(null, { start, moves }, "b")).toEqual([]);
    expect(missedMoves({ start, moves }, { start, moves }, "b")).toEqual([]);
    expect(missedMoves({ start, moves: moves.slice(0, 1) }, { start, moves: moves.slice(3) }, "b")).toEqual([]);
  });
});
