import { describe, expect, it } from "vitest";
import { applyAction } from "./applyAction.js";
import { isGameAction } from "./actions.js";
import { createGame } from "./createGame.js";
import { MOVE_RANDOM_LIMIT, type GameStart, type Move } from "./protocol.js";

const start: GameStart = {
  seats: [
    { id: "s1", name: "Ana", color: "#e53935" },
    { id: "s2", name: "Ben", color: "#1e88e5" },
  ],
  settings: { auctions: false },
  seed: "room-KXBW",
};

describe("messages carry what every browser needs to run the same game", () => {
  it("a game start is enough to create the game, the same in every browser", () => {
    const one = createGame({ players: start.seats, settings: start.settings, seed: start.seed });
    const two = createGame({ players: start.seats, settings: start.settings, seed: start.seed });
    expect(two).toEqual(one);
    expect(one.players.map((p) => p.id)).toEqual(["s1", "s2"]);
    expect(one.settings.auctions).toBe(false);
  });

  it("a move is applied with its sender and action, and survives being sent as JSON", () => {
    const game = createGame({ players: start.seats, settings: start.settings, seed: start.seed });
    const move: Move = { seq: 1, playerId: "s1", action: { type: "roll" }, random: MOVE_RANDOM_LIMIT - 1 };
    const received = JSON.parse(JSON.stringify(move)) as Move;
    expect(received).toEqual(move);
    expect(isGameAction(received.action)).toBe(true);
    expect(applyAction(game, received.playerId, received.action).ok).toBe(true);
    expect(applyAction(game, "s2", received.action).ok).toBe(false);
  });

  it("the largest random value is a safe whole number", () => {
    expect(Number.isSafeInteger(MOVE_RANDOM_LIMIT - 1)).toBe(true);
  });
});
