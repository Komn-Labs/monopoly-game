import type { Notice } from "@game/shared";
import { describe, expect, it, vi } from "vitest";
import { Rooms, arrived, show, shownAs, tapped } from "./notices.js";

const site = "https://spinit.test";
let made = 0;
const page = (path: string, visibilityState: "visible" | "hidden" = "hidden") => ({ id: `client-${++made}`, url: site + path, visibilityState, focus: vi.fn(async () => {}) });
const windows = (...pages: ReturnType<typeof page>[]) => ({ matchAll: async () => pages, openWindow: vi.fn(async () => {}) });

/** The browser's store, as much of it as the rooms use. */
function stores() {
  const items = new Map<string, string>();
  const store = {
    keys: async () => [...items.keys()].map((path) => ({ url: site + path })),
    match: async (path: string) => (items.has(path) ? new Response(items.get(path)) : undefined),
    put: async (path: string, said: Response) => void items.set(path, await said.text()),
    delete: async ({ url }: { url: string }) => items.delete(new URL(url).pathname),
  };
  return { items, open: vi.fn(async () => store as unknown as Cache) };
}
const rooms = (open: ReturnType<typeof windows>) => new Rooms(stores(), open);

describe("how a notice reads", () => {
  it("says what happened and in which room, and leads there", () => {
    const said = (notice: Notice) => {
      const { title, body, path } = shownAs(notice);
      expect(path).toBe("/room/ABCDE");
      return [title, body];
    };
    expect(said({ kind: "started", code: "ABCDE", yourTurn: false })).toEqual(["The game has started", "Room ABCDE"]);
    expect(said({ kind: "started", code: "ABCDE", yourTurn: true })).toEqual(["The game has started", "It’s your turn. Room ABCDE"]);
    expect(said({ kind: "turn", code: "ABCDE" })).toEqual(["It’s your turn", "Room ABCDE"]);
    expect(said({ kind: "offer", code: "ABCDE", from: "Uma" })).toEqual(["Uma offers you a trade", "Room ABCDE"]);
    expect(said({ kind: "clock", code: "ABCDE", seconds: 20 })).toEqual(["20 seconds left to play", "Then you are out of the game. Room ABCDE"]);
  });

  it("puts the clock's warning in the place of the turn's, and leaves an offer beside them", () => {
    const tag = (notice: Notice) => shownAs(notice).tag;
    const turn = tag({ kind: "turn", code: "ABCDE" });
    expect(tag({ kind: "clock", code: "ABCDE", seconds: 20 })).toBe(turn);
    expect(tag({ kind: "started", code: "ABCDE", yourTurn: true })).toBe(turn);
    expect(tag({ kind: "offer", code: "ABCDE", from: "Uma" })).not.toBe(turn);
    expect(tag({ kind: "turn", code: "FGHIJ" })).not.toBe(turn);
  });

  it("still calls the player back with one it doesn't know, or can't read", async () => {
    expect(shownAs({ kind: "party", code: "ABCDE" } as unknown as Notice)).toMatchObject({ title: "The game needs you", path: "/room/ABCDE" });
    const broken = () => {
      throw new Error("no JSON");
    };
    for (const read of [broken, () => null as unknown as Notice, () => ({ kind: "turn" }) as Notice]) expect(await arrived(read, rooms(windows()))).toMatchObject({ title: "The game needs you", path: "/" });
  });
});

describe("a notice that arrives", () => {
  const turn = () => ({ kind: "turn", code: "ABCDE" }) as const;
  it("is shown while the room is hidden, closed, or another room is looked at", async () => {
    for (const open of [windows(), windows(page("/room/ABCDE")), windows(page("/", "visible")), windows(page("/room/FGHIJ", "visible"))]) expect(await arrived(turn, rooms(open))).toMatchObject({ title: "It’s your turn", looking: false });
  });
  it("is known to be of a room the player looks at again", async () => {
    expect(await arrived(turn, rooms(windows(page("/"), page("/room/ABCDE", "visible"))))).toMatchObject({ looking: true });
  });

  it("is always shown: to who looks at the room without a sound, and gone at once", async () => {
    const [old, own] = [{ close: vi.fn() }, { close: vi.fn() }];
    const phone = { showNotification: vi.fn(async () => {}), getNotifications: vi.fn(async (which?: { tag?: string }) => (which?.tag === "ABCDE-turn" ? [own] : [old, own]) as unknown as Notification[]) };
    const shown = shownAs(turn());
    await show({ ...shown, looking: false }, phone);
    expect(phone.showNotification).toHaveBeenLastCalledWith("It’s your turn", expect.objectContaining({ body: "Room ABCDE", tag: "ABCDE-turn", renotify: true, data: "/room/ABCDE" }));
    expect(own.close).not.toHaveBeenCalled();
    await show({ ...shown, looking: true }, phone);
    expect(phone.showNotification).toHaveBeenCalledTimes(2);
    expect(phone.showNotification).toHaveBeenLastCalledWith("It’s your turn", expect.objectContaining({ silent: true }));
    expect([old.close.mock.calls.length, own.close.mock.calls.length]).toEqual([0, 1]);
  });
});

describe("which page has a room", () => {
  it("is what the page said, not the address it was loaded with", async () => {
    const [made, left] = [page("/"), page("/room/ABCDE")];
    const open = windows(made, left);
    const known = rooms(open);
    await known.say(made.id, "ABCDE");
    await known.say(left.id, null);
    expect(await known.at("/room/ABCDE")).toEqual([made]);
    await tapped("/room/ABCDE", known, open);
    expect([made.focus.mock.calls.length, open.openWindow.mock.calls.length]).toEqual([1, 0]);
    await known.say(made.id, "FGHIJ");
    expect(await known.at("/room/ABCDE")).toEqual([]);
  });

  it("is still known to a service worker started anew, and forgotten with the page", async () => {
    const [one, two] = [page("/"), page("/")];
    const kept = stores();
    await new Rooms(kept, windows(one, two)).say(one.id, "ABCDE");
    expect(await new Rooms(kept, windows(one, two)).at("/room/ABCDE")).toEqual([one]);
    await new Rooms(kept, windows(two)).say(two.id, "FGHIJ");
    expect([...kept.items.keys()]).toEqual([`/${two.id}`]);
  });

  it("is told by its address when the browser's store can't be opened", async () => {
    const room = page("/room/ABCDE");
    const broken = { open: async () => Promise.reject(new Error("disk")) };
    expect(await new Rooms(broken, windows(page("/"), room)).at("/room/ABCDE")).toEqual([room]);
  });
});

describe("a tap", () => {
  it("brings the room's own page to the front", async () => {
    const [home, room] = [page("/"), page("/room/ABCDE")];
    const open = windows(home, room);
    await tapped("/room/ABCDE", rooms(open), open);
    expect([home.focus.mock.calls.length, room.focus.mock.calls.length, open.openWindow.mock.calls.length]).toEqual([0, 1, 0]);
  });
  it("opens the room anew if no page has it", async () => {
    const open = windows(page("/"));
    await tapped("/room/ABCDE", rooms(open), open);
    expect(open.openWindow).toHaveBeenCalledWith("/room/ABCDE");
  });
});
