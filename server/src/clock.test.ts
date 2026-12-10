/**
 * The turn clock, with the examples of SPEC.md Part 2, C2 as tests. Times are
 * in seconds for reading; the clock counts milliseconds.
 */
import { describe, expect, it } from "vitest";
import { applyAction, type GameState } from "@game/shared";
import { atStage, newGame } from "../../shared/src/testUtils.js";
import { CLOCK_TIMES, TurnClock } from "./clock.js";

const s = (seconds: number) => seconds * 1000;

/** A 3-player game on p1's turn, and a clock following it from time 0. */
function setup(away: string[] = []) {
  const state = newGame(3);
  const clock = new TurnClock();
  clock.follow(state, 0, null, away);
  return { state, clock };
}

/** When and why the clock removes someone, in seconds. */
const removal = (clock: TurnClock) => {
  const due = clock.dues().find((d) => d.action.type === "removePlayer");
  return due && { at: due.at / 1000, ...due.action };
};

/** When the clock opens the vote to kick, in seconds, or null. */
const kickOpens = (clock: TurnClock) => {
  const due = clock.dues().find((d) => d.action.type === "openKick");
  return due ? { at: due.at / 1000, ...due.action } : null;
};

describe("the turn clock", () => {
  it("removes a connected player who doesn't play for 90 s; Kick would show from 30 s", () => {
    const { clock } = setup();
    expect(removal(clock)).toEqual({ at: 90, type: "removePlayer", playerId: "p1", reason: "idle" });
    expect(clock.view(s(10))).toEqual({ playerId: "p1", removeInMs: s(80), reason: "idle", canExtend: false });
  });

  it("idle 20 s, then the connection is lost: 30 s to return, and others may add 1 minute, never past 90 s", () => {
    const { clock } = setup();
    clock.lost("p1", s(20));
    expect(removal(clock)).toMatchObject({ at: 50, reason: "disconnected" });
    expect(clock.canExtend()).toBe(true);

    expect(clock.extend("p1")).toBe(false); // not the player themselves
    expect(clock.extend("p2")).toBe(true);
    expect(clock.extend("p3")).toBe(false); // two presses still give one minute
    expect(removal(clock)).toMatchObject({ at: 90, reason: "disconnected" }); // 20 + 30 + 60 = 110, capped at 90
  });

  it("idle 5 s, lost: the extra minute counts in full when it fits", () => {
    const { clock } = setup();
    clock.lost("p1", s(5));
    clock.extend("p2");
    // 5 + 30 + 60 = 95: still capped at 90.
    expect(removal(clock)?.at).toBe(90);
    const fresh = setup().clock;
    fresh.lost("p1", 0);
    expect(fresh.extend("p3")).toBe(true);
    expect(removal(fresh)?.at).toBe(90);
  });

  it("idle 40 s, then the connection is lost: 30 s to return, no extra minute", () => {
    const { clock } = setup();
    clock.lost("p1", s(40));
    expect(removal(clock)).toMatchObject({ at: 70, reason: "disconnected" });
    expect(clock.canExtend()).toBe(false);
    expect(clock.extend("p2")).toBe(false);
  });

  it("back after a lost connection: 30 s to make a move", () => {
    const { clock } = setup();
    clock.lost("p1", s(10));
    clock.back("p1", s(20));
    expect(removal(clock)).toMatchObject({ at: 50, reason: "idle" });
    // But never past 90 s in all.
    const late = setup().clock;
    late.lost("p1", s(25));
    late.extend("p2");
    late.back("p1", s(80));
    expect(removal(late)?.at).toBe(90);
  });

  it("gives the extra minute once a turn: a second lost connection in the turn gets 30 s only", () => {
    const { state, clock } = setup();
    clock.lost("p1", s(5));
    clock.extend("p2");
    clock.back("p1", s(10));
    // p1 rolls (an allowed move): the count starts again.
    const rolled = applyAction(state, "p1", { type: "roll" });
    if (!rolled.ok) throw new Error(rolled.reason);
    clock.follow(rolled.state, s(12), "p1", []);
    clock.lost("p1", s(15));
    expect(clock.canExtend()).toBe(false);
    expect(removal(clock)?.at).toBe(45);
  });

  it("starts again at 0 for each player's turn, with a new extra minute", () => {
    const { state, clock } = setup();
    clock.lost("p1", s(5));
    clock.extend("p2");
    const next: GameState = { ...state, currentPlayerIndex: 1, turn: { ...state.turn, number: 2 } };
    clock.follow(next, s(30), null, []);
    expect(removal(clock)).toMatchObject({ at: 120, playerId: "p2", reason: "idle" });
    clock.lost("p2", s(40));
    expect(clock.canExtend()).toBe(true);
  });

  it("counts a player who is away when their turn starts as having just lost the connection", () => {
    const { clock } = setup(["p1"]);
    expect(removal(clock)).toMatchObject({ at: 30, playerId: "p1", reason: "disconnected" });
    expect(clock.canExtend()).toBe(true);
  });

  it("doesn't time a player who loses the connection off their turn", () => {
    const { clock } = setup();
    clock.lost("p2", s(5));
    expect(removal(clock)).toMatchObject({ at: 90, playerId: "p1" });
    expect(clock.view(s(5))?.playerId).toBe("p1");
  });

  it("is not stopped by a move the rules refuse", () => {
    const { state, clock } = setup();
    clock.follow(state, s(50), null, []);
    expect(removal(clock)?.at).toBe(90);
  });

  it("waits for nobody in a finished game", () => {
    const { state, clock } = setup();
    clock.follow({ ...state, status: "finished" }, s(10), null, []);
    expect(clock.next()).toBeNull();
    expect(clock.view(s(10))).toBeNull();
  });
});

describe("opening the vote to kick", () => {
  it("is due 30 s after the player's turn begins, for a player who stays connected", () => {
    const { clock } = setup();
    expect(kickOpens(clock)).toEqual({ at: 30, type: "openKick", playerId: "p1" });
    // It comes before the removal at 90 s.
    expect(clock.next()).toMatchObject({ at: s(30), action: { type: "openKick" } });
  });

  it("is not due once it is open, and again 30 s after a move closes it", () => {
    const { state, clock } = setup();
    const opened = applyAction(state, "server", { type: "openKick", playerId: "p1" });
    if (!opened.ok) throw new Error(opened.reason);
    clock.follow(opened.state, s(30), null, []);
    expect(kickOpens(clock)).toBeNull();
    expect(removal(clock)?.at).toBe(90);

    // The player rolls: the vote closes, the count starts again.
    const rolled = applyAction(opened.state, "p1", { type: "roll" });
    if (!rolled.ok) throw new Error(rolled.reason);
    clock.follow(rolled.state, s(40), "p1", []);
    expect(kickOpens(clock)).toEqual({ at: 70, type: "openKick", playerId: "p1" });
  });

  it("is not due for a player who lost the connection, or came back: they have their own 30 s", () => {
    const lost = setup(["p1"]).clock;
    expect(kickOpens(lost)).toBeNull();
    const back = setup().clock;
    back.lost("p1", s(5));
    expect(kickOpens(back)).toBeNull();
    back.back("p1", s(10));
    expect(kickOpens(back)).toBeNull();
  });

  it("is not due in an auction, a finished game, or for a player who isn't on turn", () => {
    const clock = new TurnClock();
    clock.follow(atStage(newGame(3), { type: "auction", tileIndex: 1, highBid: 0, highBidderId: null }), 0, null, []);
    expect(kickOpens(clock)).toBeNull();
    clock.follow({ ...newGame(3), status: "finished" }, s(10), null, []);
    expect(kickOpens(clock)).toBeNull();
  });
});

describe("the auction clock", () => {
  const auction = (highBid: number, highBidderId: string | null) =>
    atStage(newGame(3), { type: "auction", tileIndex: 1, highBid, highBidderId });

  it("closes an auction its time after it opens, and again after each bid; nobody is timed meanwhile", () => {
    const clock = new TurnClock();
    clock.follow(auction(0, null), 0, null, []);
    expect(clock.next()).toEqual({ at: CLOCK_TIMES.auctionMs, action: { type: "closeAuction" } });
    expect(clock.view(0)).toBeNull();

    clock.follow(auction(10, "p2"), s(4), "p2", []);
    expect(clock.next()?.at).toBe(s(4) + CLOCK_TIMES.auctionMs);
    // Something else changes (a trade answered): the countdown goes on.
    clock.follow(auction(10, "p2"), s(6), "p3", []);
    expect(clock.next()?.at).toBe(s(4) + CLOCK_TIMES.auctionMs);
  });

  it("after the auction, gives the turn's player a fresh count", () => {
    const clock = new TurnClock();
    clock.follow(newGame(3), 0, null, []);
    clock.follow(auction(0, null), s(60), "p1", []);
    clock.follow(atStage(newGame(3), { type: "awaitingEndTurn" }), s(75), null, []);
    expect(removal(clock)).toMatchObject({ at: 165, playerId: "p1" });
  });
});
