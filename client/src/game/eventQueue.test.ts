import { describe, expect, it } from "vitest";
import {
  JAIL_INDEX,
  applyAction,
  availableActions,
  createGame,
  getCurrentPlayer,
  nextFloat,
  seedRng,
  type GameAction,
  type GameEvent,
  type GameState,
} from "@game/shared";
import { applyEventToView, hopPath, viewDifferences, withPosition } from "./eventQueue.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

const replay = (state: GameState, events: GameEvent[]) => events.reduce(applyEventToView, state);

describe("hopPath", () => {
  it("lists each tile forward, ending on the destination", () => {
    expect(hopPath(5, 3)).toEqual([6, 7, 8]);
  });

  it("wraps past Start", () => {
    expect(hopPath(38, 4)).toEqual([39, 0, 1, 2]);
  });

  it("goes backwards for negative steps, wrapping below 0", () => {
    expect(hopPath(2, -3)).toEqual([1, 0, 39]);
  });

  it("is empty for no steps", () => {
    expect(hopPath(7, 0)).toEqual([]);
  });
});

describe("applyEventToView", () => {
  const game = createGame({ players, seed: "view" });

  it("doesn't change the view it is given", () => {
    const before = JSON.stringify(game);
    applyEventToView(game, { type: "moved", playerId: "a", from: 0, to: 5, steps: 5 });
    applyEventToView(game, { type: "payment", from: "a", to: "b", amount: 10, reason: "rent" });
    expect(JSON.stringify(game)).toBe(before);
  });

  it("moves money between players, the bank and the pot", () => {
    let view = applyEventToView(game, { type: "payment", from: "a", to: "pot", amount: 100, reason: "tax" });
    view = applyEventToView(view, { type: "payment", from: "pot", to: "b", amount: 60, reason: "holidayPot" });
    view = applyEventToView(view, { type: "payment", from: "bank", to: "c", amount: 200, reason: "passedStart" });
    expect(view.players.map((p) => p.cash)).toEqual([1400, 1560, 1700]);
    expect(view.holidayPot).toBe(40);
  });

  it("sends a player to jail and lets them out", () => {
    let view = applyEventToView(game, { type: "wentToJail", playerId: "b", reason: "goToJailTile" });
    expect(view.players[1]).toMatchObject({ position: JAIL_INDEX, inJail: true, jailTurns: 0 });
    view = applyEventToView(view, { type: "stayedInJail", playerId: "b", failedRolls: 2 });
    expect(view.players[1]?.jailTurns).toBe(2);
    view = applyEventToView(view, { type: "leftJail", playerId: "b", how: "paidFine" });
    expect(view.players[1]).toMatchObject({ inJail: false, jailTurns: 0 });
  });

  it("records the buyer and the next player's turn", () => {
    let view = applyEventToView(game, { type: "bought", playerId: "c", tileIndex: 1, price: 60 });
    view = applyEventToView(view, { type: "turnStarted", playerId: "c", turnNumber: 4 });
    expect(view.properties[1]?.owner).toBe("c");
    expect(view.currentPlayerIndex).toBe(2);
    expect(view.turn.number).toBe(4);
  });
});

describe("withPosition", () => {
  it("moves one player without changing the view it is given", () => {
    const game = createGame({ players, seed: "hop" });
    const view = withPosition(game, "b", 12);
    expect(view.players.map((p) => p.position)).toEqual([0, 12, 0]);
    expect(game.players[1]?.position).toBe(0);
  });
});

describe("viewDifferences", () => {
  it("reports what the view got wrong", () => {
    const game = createGame({ players, seed: "diff" });
    const view = applyEventToView(game, { type: "payment", from: "a", to: "bank", amount: 5, reason: "card" });
    expect(viewDifferences(view, game)).toEqual(["Ann cash: view 1495, engine 1500"]);
  });
});

describe("replaying events gives the engine's state", () => {
  // Random games through the real engine: if any rule changes something the
  // screen shows without an event saying so, the replayed view won't match.
  it.each(["one", "two", "three", "four", "five"])("seed %s, 600 actions", (seed) => {
    let state = createGame({ players, seed, settings: { holidayPot: seed === "two" || seed === "four" } });
    let rng = seedRng(`choices-${seed}`);
    const seen = new Set<string>();

    for (let i = 0; i < 600; i++) {
      const playerId = getCurrentPlayer(state).id;
      const options = availableActions(state, playerId);
      expect(options.length).toBeGreaterThan(0);
      const [r, next] = nextFloat(rng);
      rng = next;
      const type = options[Math.floor(r * options.length)]!;

      const result = applyAction(state, playerId, { type } as GameAction);
      if (!result.ok) throw new Error(result.reason);
      for (const event of result.events) seen.add(event.type);

      expect(viewDifferences(replay(state, result.events), result.state)).toEqual([]);
      state = result.state;
    }

    // The games must actually exercise moving, money, buying and jail.
    for (const type of ["moved", "payment", "bought", "wentToJail", "leftJail", "turnStarted"]) {
      expect(seen).toContain(type);
    }
  });
});
