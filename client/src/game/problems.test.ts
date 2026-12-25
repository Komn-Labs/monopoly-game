import { describe, expect, it } from "vitest";
import type { ErrorCode } from "@game/shared";
import { applyAction, createGame } from "@game/shared";
import { BACK_ONLINE_MS, DOWN_AFTER_MS, REMOVED_BECAUSE, nextBackOnline, type BackOnline, WAKING_AFTER_MS, describeProblem, joinProblem, lostSeatProblem, removalToShow, serverWait } from "./problems.js";
import { NOBODY } from "./viewer.js";

describe("which refusals get an error screen", () => {
  it("a room that isn't there, is full, or has started: a screen naming the room", () => {
    expect(joinProblem("not-found", " kxbwqz ")).toEqual({ kind: "not-found", code: "KXBWQZ" });
    expect(joinProblem("full", "ABCD")).toEqual({ kind: "full", code: "ABCD" });
    expect(joinProblem("game-started", "ABCD")).toEqual({ kind: "game-started", code: "ABCD" });
  });

  it.each<ErrorCode>(["name-taken", "bad-name", "too-many-guesses", "server-busy", "bad-message", "server-error"])(
    "%s stays a line under the form, where it can be fixed",
    (code) => {
      expect(joinProblem(code, "ABCD")).toBeNull();
    },
  );
});

describe("what each error screen says and offers", () => {
  it("a room not found: check the code, and home", () => {
    const screen = describeProblem({ kind: "not-found", code: "KXBWQZ" });
    expect(screen.title).toBe("Room not found");
    expect(screen.text).toContain("KXBWQZ");
    expect(screen.ways).toEqual(["home"]);
  });

  it("a full room, or one already playing: watch it first, or home", () => {
    expect(describeProblem({ kind: "full", code: "ABCD" })).toMatchObject({ title: "Room ABCD is full", ways: ["watch", "home"] });
    const started = describeProblem({ kind: "game-started", code: "ABCD" });
    expect(started.title).toBe("The game has already started");
    expect(started.text).toContain("watch");
    expect(started.ways).toEqual(["watch", "home"]);
  });

  it("out of the room: the reason as given, and home", () => {
    expect(describeProblem({ kind: "left-room", message: "Room ABCD closed: every player left" })).toEqual({
      title: "You're out of the room",
      text: "Room ABCD closed: every player left",
      ways: ["home"],
    });
  });

  it("says why a player was taken out of the game, for every reason", () => {
    for (const text of Object.values(REMOVED_BECAUSE)) expect(text).toMatch(/\.$/);
    expect(REMOVED_BECAUSE.kicked).toContain("voted");
  });
});

describe("when to tell this screen's player they are out of the game", () => {
  const game = createGame({
    players: ["Ana", "Ben", "Cy"].map((name, i) => ({ id: `p${i + 1}`, name, color: `#00000${i}` })),
    seed: "removed",
  });
  const removed = applyAction(game, "server", { type: "removePlayer", playerId: "p2", reason: "disconnected" });
  if (!removed.ok) throw new Error(removed.reason);

  it("the removed player's own screen, with why", () => {
    expect(removalToShow(removed.state, "p2")).toBe("disconnected");
  });

  it("not the others, nor one screen, nor a watcher, nor before it happens", () => {
    expect(removalToShow(removed.state, "p1")).toBeNull();
    expect(removalToShow(removed.state, null)).toBeNull();
    expect(removalToShow(removed.state, NOBODY)).toBeNull();
    expect(removalToShow(game, "p2")).toBeNull();
  });

  it("not once the game is over", () => {
    const over = applyAction(removed.state, "server", { type: "removePlayer", playerId: "p3", reason: "idle" });
    if (!over.ok) throw new Error(over.reason);
    expect(over.state.status).toBe("finished");
    expect(removalToShow(over.state, "p2")).toBeNull();
  });
});

describe("waiting for the server", () => {
  it("connected is connected, however long it took", () => {
    expect(serverWait(true, 0)).toBe("connected");
    expect(serverWait(true, DOWN_AFTER_MS * 2)).toBe("connected");
  });

  it("first just connecting, then waking up (a free server sleeps), and down only after two minutes", () => {
    expect(serverWait(false, 0)).toBe("connecting");
    expect(serverWait(false, WAKING_AFTER_MS - 1)).toBe("connecting");
    expect(serverWait(false, WAKING_AFTER_MS)).toBe("waking");
    // A sleeping server takes about a minute to wake: never "down" before that.
    expect(serverWait(false, 60_000)).toBe("waking");
    expect(serverWait(false, 90_000)).toBe("waking");
    expect(serverWait(false, DOWN_AFTER_MS)).toBe("down");
    expect(DOWN_AFTER_MS).toBeGreaterThanOrEqual(120_000);
  });
});

describe("a seat that can't be taken back", () => {
  it("says why on that room's page, or away from any room", () => {
    expect(lostSeatProblem("Gone", "KXBWQZ", "KXBWQZ")).toBe("Gone");
    expect(lostSeatProblem("Gone", "KXBWQZ", null)).toBe("Gone");
  });

  it("says nothing over another room's invite link, so the invite page shows", () => {
    expect(lostSeatProblem("Gone", "KXBWQZ", "ABCD")).toBeNull();
  });
});

describe("a device with no internet", () => {
  it("is offline at once, whatever the time, until the server answers", () => {
    for (const ms of [0, WAKING_AFTER_MS - 1, WAKING_AFTER_MS, 60_000, DOWN_AFTER_MS, DOWN_AFTER_MS * 5]) {
      expect(serverWait(false, ms, false)).toBe("offline");
    }
    // A connection that is still there is a connection, whatever the device says.
    expect(serverWait(true, 0, false)).toBe("connected");
  });

  it("changes nothing for a device that says it is online: a slow or sleeping server still waits, wakes, then is down", () => {
    expect(serverWait(false, 0, true)).toBe("connecting");
    expect(serverWait(false, WAKING_AFTER_MS, true)).toBe("waking");
    expect(serverWait(false, DOWN_AFTER_MS - 1, true)).toBe("waking");
    expect(serverWait(false, DOWN_AFTER_MS, true)).toBe("down");
    expect(serverWait(false, 60_000)).toBe("waking"); // online is the default
  });
});

describe("saying 'back online'", () => {
  const start: BackOnline = { wasOffline: false, shown: false };

  it("stays quiet while nothing was lost", () => {
    for (const server of ["connected", "connecting", "waking", "down"] as const) expect(nextBackOnline(start, server)).toBe(start);
  });

  it("is armed when the internet goes, and starts when the page is no longer offline, once", () => {
    const gone = nextBackOnline(start, "offline");
    expect(gone).toEqual({ wasOffline: true, shown: false });
    expect(nextBackOnline(gone, "offline")).toBe(gone); // still offline: nothing new
    const back = nextBackOnline(gone, "connecting");
    expect(back).toEqual({ wasOffline: false, shown: true });
    // The connection and the stages after it don't start it again.
    for (const server of ["connecting", "waking", "connected"] as const) expect(nextBackOnline(back, server)).toBe(back);
  });

  it("goes at once if the internet goes again while it shows, and comes again after that", () => {
    const back = nextBackOnline(nextBackOnline(start, "offline"), "connecting");
    const again = nextBackOnline(back, "offline");
    expect(again).toEqual({ wasOffline: true, shown: false });
    expect(nextBackOnline(again, "connected")).toEqual({ wasOffline: false, shown: true });
  });

  it("shows for a few seconds, no longer", () => {
    expect(BACK_ONLINE_MS).toBeGreaterThanOrEqual(2000);
    expect(BACK_ONLINE_MS).toBeLessThanOrEqual(6000);
  });
});
