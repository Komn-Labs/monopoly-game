import { describe, expect, it } from "vitest";
import { applyAction, availableActions } from "./applyAction.js";
import { isTurnActionType, type GameAction } from "./actions.js";
import { DEFAULT_SETTINGS, STARTING_CASH_CHOICES } from "./config.js";
import { THEMES } from "./themes.js";
import { applyMove, gameStartProblem, isSettingsChange, onlineSettingsProblem, startOnlineGame } from "./online.js";
import type { GameStart, Move } from "./protocol.js";
import { seedRng } from "./rng.js";
import type { GameState } from "./types.js";

const start: GameStart = {
  seats: [
    { id: "a", name: "Ana", color: "#e53935" },
    { id: "b", name: "Ben", color: "#1e88e5" },
  ],
  settings: {},
  seed: "room seed",
};

const move = (random: number, action: GameAction = { type: "roll" }, playerId = "a", seq = 1): Move => ({ seq, playerId, action, random });

function applied(state: GameState, m: Move): GameState {
  const result = applyMove(state, m);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe("starting an online game", () => {
  it("gives every browser the same game from the same start", () => {
    expect(startOnlineGame(start)).toEqual(startOnlineGame(clone(start)));
    expect(startOnlineGame(start).players.map((p) => p.name)).toEqual(["Ana", "Ben"]);
  });
});

describe("applying a move", () => {
  it("gives the same game in every browser for the same moves", () => {
    const play = () => {
      let state = startOnlineGame(start);
      for (let seq = 1; seq <= 30; seq++) {
        const player = state.players[state.currentPlayerIndex]!.id;
        const type = availableActions(state, player).find(isTurnActionType)!;
        state = applied(state, move(seq * 7919, { type } as GameAction, player, seq));
      }
      return state;
    };
    expect(play()).toEqual(play());
  });

  it("takes its dice from the move's random value, not from the state", () => {
    const game = startOnlineGame(start);
    const otherGenerator = { ...game, rng: seedRng("someone who knows the state") };
    const dice = (state: GameState, random: number) => applied(state, move(random)).turn.lastRoll;

    // Whatever the state's generator, the same random value rolls the same dice.
    expect(dice(otherGenerator, 7)).toEqual(dice(game, 7));
    // Different random values roll different dice, so the state can't predict them.
    const rolls = new Set(Array.from({ length: 40 }, (_, random) => JSON.stringify(dice(game, random))));
    expect(rolls.size).toBeGreaterThan(10);
  });

  it("is refused by the rules like any action, from the player in the move", () => {
    const game = startOnlineGame(start);
    const wrongPlayer = applyMove(game, move(5, { type: "roll" }, "b"));
    const wrongTime = applyMove(game, move(5, { type: "endTurn" }));

    expect(wrongPlayer).toEqual(applyAction(game, "b", { type: "roll" }));
    expect(wrongPlayer.ok).toBe(false);
    expect(wrongTime.ok).toBe(false);
  });

  it("doesn't change the state it is given", () => {
    const game = startOnlineGame(start);
    const before = clone(game);
    applyMove(game, move(3));
    expect(game).toEqual(before);
  });
});

describe("settings sent to start a game", () => {
  it.each([
    [{}, true],
    [{ auctions: false, startingCash: 2000, maxPlayers: 4 }, true],
    [{ freeParking: true }, false],
    [{ auctions: "no" }, false],
    [{ startingCash: "2000" }, false],
    [null, false],
    [[], false],
    ["auctions", false],
  ])("%j is a settings change: %s", (value, valid) => {
    expect(isSettingsChange(value)).toBe(valid);
  });

  it("are checked like a new game's, so no browser gets a game it can't create", () => {
    expect(gameStartProblem(start)).toBeNull();
    expect(gameStartProblem({ ...start, settings: { startingCash: -1 } })).toMatch(/cash/i);
    expect(gameStartProblem({ ...start, seats: start.seats.slice(0, 1) })).not.toBeNull();
    expect(gameStartProblem({ ...start, settings: { holidayPot: 1 } as never })).not.toBeNull();
  });

  it("online, are only the choices a room's host has", () => {
    expect(STARTING_CASH_CHOICES).toContain(DEFAULT_SETTINGS.startingCash);
    for (const startingCash of STARTING_CASH_CHOICES) expect(onlineSettingsProblem({ startingCash })).toBeNull();
    expect(onlineSettingsProblem(DEFAULT_SETTINGS)).toBeNull();
    expect(onlineSettingsProblem({ maxPlayers: 2 })).toBeNull();
    for (const startingCash of [1, 1499, 2500, 1e300, Infinity, NaN]) expect(onlineSettingsProblem({ startingCash })).toMatch(/cash/i);
    for (const maxPlayers of [1, 7, 2.5, NaN]) expect(onlineSettingsProblem({ maxPlayers })).toMatch(/players/i);
    for (const { id } of THEMES) expect(onlineSettingsProblem({ themeId: id })).toBeNull();
    expect(onlineSettingsProblem({ themeId: "nope" } as never)).toMatch(/theme/i);
    expect(onlineSettingsProblem({ auctions: "yes" } as never)).not.toBeNull();
    // A one-screen game may start with any cash above 0; a game started online may not.
    expect(gameStartProblem({ ...start, settings: { startingCash: 1234 } })).toMatch(/cash/i);
  });
});

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
