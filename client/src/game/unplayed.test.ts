import { describe, expect, it } from "vitest";
import { createGame, type GameEvent } from "@game/shared";
import { unplayed } from "./unplayed.js";

const game = createGame({ players: [{ id: "a", name: "Ann", color: "#f00" }, { id: "b", name: "Bob", color: "#00f" }], seed: "unplayed" });
const e = (n: number): GameEvent => ({ type: "turnStarted", playerId: "a", turnNumber: n });

describe("unplayed", () => {
  it("is the rest of the move being played, then the moves waiting, in order", () => {
    const rest = unplayed({ events: [e(1), e(2), e(3)], after: game }, 1, [{ events: [e(4)], after: game }, { events: [e(5)], after: game }]);
    expect(rest.map((move) => move.events.map((ev) => (ev as { turnNumber: number }).turnNumber))).toEqual([[2, 3], [4], [5]]);
  });

  it("is only the waiting moves when none is being played, and nothing when nothing is held", () => {
    expect(unplayed(null, 0, [{ events: [e(1)], after: game }])).toHaveLength(1);
    expect(unplayed(null, 0, [])).toEqual([]);
  });

  it("a move all of whose events are in the log leaves nothing of its own to tell", () => {
    expect(unplayed({ events: [e(1)], after: game }, 1, [])[0]!.events).toEqual([]);
  });
});
