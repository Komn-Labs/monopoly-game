import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@game/shared";
import type { Session, SessionStorage } from "./onlineSession.js";
import { KEPT_KEY, KEPT_MS, SeatLocks, forgetSeat, keepForLater, keepSeat, keptSeats, type LockManagerLike } from "./seatKeeper.js";

function memory(): SessionStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v), removeItem: (k) => void items.delete(k) };
}

const { maxPlayers: _size, ...rules } = DEFAULT_SETTINGS;
const seats = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
];
const session = (code = "KXBWQZ", seatId = "b", token = "secret"): Session => ({
  room: { code, visibility: "private", maxPlayers: 2, seats, hostId: "a", settings: rules, started: false, away: [] },
  seatId,
  token,
  game: null,
});

describe("kept seats", () => {
  it("keeps a seat for later, with its token", () => {
    const store = memory();
    keepSeat(store, session(), 1000);
    expect(keptSeats(store, 2000).map((k) => [k.session.room.code, k.session.seatId, k.session.token])).toEqual([["KXBWQZ", "b", "secret"]]);
  });

  it("offers a seat for KEPT_MS after it was last used, and not after", () => {
    const store = memory();
    keepSeat(store, session(), 1000);
    expect(keptSeats(store, 1000 + KEPT_MS)).toHaveLength(1);
    expect(keptSeats(store, 1000 + KEPT_MS + 1)).toHaveLength(0);
  });

  it("keeping the same seat again renews it instead of adding a second", () => {
    const store = memory();
    keepSeat(store, session(), 1000);
    keepSeat(store, session(), 5000);
    expect(keptSeats(store, 5000)).toHaveLength(1);
    expect(keptSeats(store, 1000 + KEPT_MS + 1)).toHaveLength(1);
  });

  it("two seats of one browser (two players) are both kept, newest first", () => {
    const store = memory();
    keepSeat(store, session("KXBWQZ", "a", "t1"), 1000);
    keepSeat(store, session("KXBWQZ", "b", "t2"), 2000);
    expect(keptSeats(store, 3000).map((k) => k.session.token)).toEqual(["t2", "t1"]);
  });

  it("forgets one seat and keeps the other; the last one out removes the key", () => {
    const store = memory();
    keepSeat(store, session("KXBWQZ", "a", "t1"), 1000);
    keepSeat(store, session("KXBWQZ", "b", "t2"), 2000);
    forgetSeat(store, "KXBWQZ", "b");
    expect(keptSeats(store, 3000).map((k) => k.session.token)).toEqual(["t1"]);
    forgetSeat(store, "KXBWQZ", "a");
    expect(store.items.has(KEPT_KEY)).toBe(false);
  });

  it("forgets a seat whose game is over: there is nothing to go back to", () => {
    const store = memory();
    keepForLater(store, session(), false, 1000);
    expect(keptSeats(store, 1000)).toHaveLength(1);
    keepForLater(store, session(), true, 2000);
    expect(keptSeats(store, 2000)).toEqual([]);
  });

  it("keeps no more than four, dropping the oldest", () => {
    const store = memory();
    for (let i = 0; i < 6; i++) keepSeat(store, session(`ROOM${i}`.replace(/\d/g, (d) => "ABCDEF"[Number(d)]!), "a", `t${i}`), 1000 + i);
    expect(keptSeats(store, 2000).map((k) => k.session.token)).toEqual(["t5", "t4", "t3", "t2"]);
  });

  it("ignores what can't be read, and a record that isn't a session", () => {
    const store = memory();
    store.setItem(KEPT_KEY, "{not json");
    expect(keptSeats(store, 1)).toEqual([]);
    store.setItem(KEPT_KEY, JSON.stringify([{ savedAt: 1, session: { token: 5 } }, { nothing: true }, 7]));
    expect(keptSeats(store, 1)).toEqual([]);
  });

  it("goes on when the storage is full", () => {
    const full: SessionStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    };
    expect(() => keepSeat(full, session(), 1)).not.toThrow();
  });
});

/** A lock manager like the browser's, in one page: a held lock refuses `ifAvailable` requests until it is let go. */
function lockManager(): LockManagerLike & { held: Set<string> } {
  const held = new Set<string>();
  return {
    held,
    request(name, _options, callback) {
      if (held.has(name)) return Promise.resolve(callback(null));
      held.add(name);
      return Promise.resolve(callback({})).finally(() => held.delete(name));
    },
    query: () => Promise.resolve({ held: [...held].map((name) => ({ name })) }),
  };
}

describe("SeatLocks", () => {
  it("a seat held in one tab is held elsewhere for another tab, until the first lets go", async () => {
    const browser = lockManager();
    const first = new SeatLocks(browser);
    const second = new SeatLocks(browser);
    expect(await first.hold("KXBWQZ", "b")).toBe(true);
    expect(await second.heldElsewhere("KXBWQZ", "b")).toBe(true);
    expect(await second.hold("KXBWQZ", "b")).toBe(false);
    first.release();
    await Promise.resolve();
    expect(await second.heldElsewhere("KXBWQZ", "b")).toBe(false);
    expect(await second.hold("KXBWQZ", "b")).toBe(true);
  });

  it("looking twice at once finds a free seat free both times (returning to a page tells it twice)", async () => {
    const tab = new SeatLocks(lockManager());
    expect(await Promise.all([tab.heldElsewhere("KXBWQZ", "b"), tab.heldElsewhere("KXBWQZ", "b")])).toEqual([false, false]);
  });

  it("another seat of the same browser is not held (two tabs can be two players)", async () => {
    const browser = lockManager();
    const first = new SeatLocks(browser);
    await first.hold("KXBWQZ", "a");
    expect(await new SeatLocks(browser).heldElsewhere("KXBWQZ", "b")).toBe(false);
  });

  it("a tab does not find its own seat held elsewhere, and holding it twice is fine", async () => {
    const tab = new SeatLocks(lockManager());
    expect(await tab.hold("KXBWQZ", "b")).toBe(true);
    expect(await tab.hold("KXBWQZ", "b")).toBe(true);
    expect(await tab.heldElsewhere("KXBWQZ", "b")).toBe(false);
  });

  it("holding another seat lets go of the first", async () => {
    const browser = lockManager();
    const tab = new SeatLocks(browser);
    await tab.hold("KXBWQZ", "a");
    await tab.hold("KXBWQZ", "b");
    await Promise.resolve();
    expect(await new SeatLocks(browser).heldElsewhere("KXBWQZ", "a")).toBe(false);
  });

  it("with no Web Locks nothing is known: no seat is held elsewhere", async () => {
    const tab = new SeatLocks(null);
    expect(await tab.hold("KXBWQZ", "b")).toBe(true);
    expect(await tab.heldElsewhere("KXBWQZ", "b")).toBe(false);
  });
});
