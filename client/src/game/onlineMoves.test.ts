import { describe, expect, it } from "vitest";
import { startOnlineGame, type GameAction, type GameStart, type Move } from "@game/shared";
import { receiveMove, type Truth } from "./onlineMoves.js";

const start: GameStart = {
  seats: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  settings: {},
  seed: "room",
};
const fresh = (): Truth => ({ state: startOnlineGame(start), seq: 0 });
const move = (seq: number, playerId: string, action: GameAction = { type: "roll" }): Move => ({ seq, playerId, action, random: 42 });

describe("a move from the server", () => {
  it("is applied with the engine, and its events are given to play", () => {
    const received = receiveMove(fresh(), move(1, "a"), "b");
    expect(received.kind).toBe("applied");
    if (received.kind !== "applied") return;
    expect(received.truth.seq).toBe(1);
    expect(received.truth.state.turn.lastRoll).not.toBeNull();
    expect(received.events.map((e) => e.type)).toContain("diceRolled");
  });

  it("gives every browser the same game", () => {
    const one = receiveMove(fresh(), move(1, "a"), "a");
    const two = receiveMove(fresh(), move(1, "a"), "b");
    expect(one.kind === "applied" && two.kind === "applied" && one.truth).toEqual(two.kind === "applied" && two.truth);
  });

  it("refused by the rules leaves the game as it was, but counts as received", () => {
    const truth = fresh();
    const received = receiveMove(truth, move(1, "b"), "a");
    expect(received).toMatchObject({ kind: "refused", truth: { state: truth.state, seq: 1 }, mine: false });
  });

  it("refused, tells its own sender why", () => {
    const received = receiveMove(fresh(), move(1, "b"), "b");
    expect(received).toMatchObject({ kind: "refused", mine: true, reason: expect.stringContaining("Ann") });
  });

  it("out of order, or twice, means this browser can't follow the game", () => {
    expect(receiveMove(fresh(), move(2, "a"), "a").kind).toBe("outOfStep");
    const first = receiveMove(fresh(), move(1, "a"), "a");
    if (first.kind !== "applied") throw new Error("first move refused");
    expect(receiveMove(first.truth, move(1, "a"), "a").kind).toBe("outOfStep");
  });
});
