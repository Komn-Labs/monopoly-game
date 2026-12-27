import type { Notice } from "@game/shared";
import { describe, expect, it, vi } from "vitest";
import { arrived, shownAs, tapped } from "./notices.js";

const site = "https://spinit.test";
const page = (path: string, visibilityState: "visible" | "hidden" = "hidden") => ({ url: site + path, visibilityState, focus: vi.fn(async () => {}) });
const windows = (...pages: ReturnType<typeof page>[]) => ({ matchAll: async () => pages, openWindow: vi.fn(async () => {}) });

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
    for (const read of [broken, () => null as unknown as Notice, () => ({ kind: "turn" }) as Notice]) expect(await arrived(read, windows())).toMatchObject({ title: "The game needs you", path: "/" });
  });
});

describe("a notice that arrives", () => {
  const turn = () => ({ kind: "turn", code: "ABCDE" }) as const;
  it("is shown while the room is hidden, closed, or another room is looked at", async () => {
    for (const open of [windows(), windows(page("/room/ABCDE")), windows(page("/", "visible")), windows(page("/room/FGHIJ", "visible"))]) expect(await arrived(turn, open)).toMatchObject({ title: "It’s your turn" });
  });
  it("is not, once the player looks at that room again", async () => {
    expect(await arrived(turn, windows(page("/"), page("/room/ABCDE", "visible")))).toBeNull();
  });
});

describe("a tap", () => {
  it("brings the room's own page to the front", async () => {
    const [home, room] = [page("/"), page("/room/ABCDE")];
    const open = windows(home, room);
    await tapped("/room/ABCDE", open);
    expect([home.focus.mock.calls.length, room.focus.mock.calls.length, open.openWindow.mock.calls.length]).toEqual([0, 1, 0]);
  });
  it("opens the room anew if no page has it", async () => {
    const open = windows(page("/"));
    await tapped("/room/ABCDE", open);
    expect(open.openWindow).toHaveBeenCalledWith("/room/ABCDE");
  });
});
