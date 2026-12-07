/** Helpers for engine tests. Not exported from the package. */
import { isTradeActionType, isTurnActionType, type GameAction, type GameEvent, type TurnActionType } from "./actions.js";
import { applyAction, availableActions } from "./applyAction.js";
import { createGame, type CreateGameOptions, type NewPlayer } from "./createGame.js";
import { rollDice, type DiceRoll } from "./movement.js";
import { nextRandom, seedRng } from "./rng.js";
import type { GameState, PlayerId, TurnStage } from "./types.js";

const COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#a855f7", "#f97316", "#eab308", "#14b8a6"];

/** Players p1, p2, … named "Player 1", "Player 2", … with distinct colours. */
export function makePlayers(count: number): NewPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    color: COLORS[i]!,
  }));
}

/** A new game with `count` players (p1 goes first) and a fixed seed, so tests are repeatable. */
export function newGame(count = 3, settings?: CreateGameOptions["settings"], seed = "test-seed"): GameState {
  return createGame({ players: makePlayers(count), settings, seed });
}

/**
 * Make `playerId` the owner of every ownable tile, so landing anywhere asks no
 * questions. For tests about movement that shouldn't stop to buy. Changes `state`.
 */
export function ownEverything(state: GameState, playerId: string): GameState {
  for (const property of Object.values(state.properties)) property.owner = playerId;
  return state;
}

/** A copy of `state` waiting at the given turn stage. */
export function atStage(state: GameState, stage: TurnStage): GameState {
  return { ...state, turn: { ...state.turn, stage } };
}

const seedCache = new Map<string, string>();

/**
 * Find a seed whose first dice rolls are exactly `wanted`, by trying seeds in
 * order. Lets tests use the real dice code with known results.
 */
export function seedForRolls(...wanted: DiceRoll[]): string {
  const key = JSON.stringify(wanted);
  const cached = seedCache.get(key);
  if (cached) return cached;

  for (let i = 0; i < 20_000_000; i++) {
    const seed = `rolls-${i}`;
    const holder = { rng: seedRng(seed) };
    const matches = wanted.every(([a, b]) => {
      const [x, y] = rollDice(() => nextRandom(holder));
      return x === a && y === b;
    });
    if (matches) {
      seedCache.set(key, seed);
      return seed;
    }
  }
  throw new Error(`No seed found for rolls ${key}`);
}

/** A copy of `state` whose next dice rolls will be exactly `rolls`. */
export function withRolls(state: GameState, ...rolls: DiceRoll[]): GameState {
  return { ...state, rng: seedRng(seedForRolls(...rolls)) };
}

/**
 * Apply a series of actions by the current player, failing the test on any
 * rejection. Give turn actions by name ("roll") and tile actions whole
 * (`{ type: "build", tileIndex: 1 }`).
 */
export function play(
  state: GameState,
  ...actions: (TurnActionType | "closeAuction" | GameAction)[]
): { state: GameState; events: GameEvent[] } {
  let current = state;
  const events: GameEvent[] = [];
  for (const item of actions) {
    const action: GameAction = typeof item === "string" ? { type: item } : item;
    const playerId = current.players[current.currentPlayerIndex]!.id;
    const result = applyAction(current, playerId, action);
    if (!result.ok) {
      throw new Error(`${JSON.stringify(action)} by ${playerId} was rejected (${result.code}): ${result.reason}`);
    }
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events };
}

/** One action by `playerId` (for actions of players off their turn, such as bids), failing the test on a rejection. */
export function playAs(
  state: GameState,
  playerId: PlayerId,
  action: GameAction,
): { state: GameState; events: GameEvent[] } {
  const result = applyAction(state, playerId, action);
  if (!result.ok) {
    throw new Error(`${JSON.stringify(action)} by ${playerId} was rejected (${result.code}): ${result.reason}`);
  }
  return { state: result.state, events: result.events };
}

/**
 * `availableActions` without tile actions (build, …), for tests about the
 * turn's own choices. Declaring bankruptcy, open on almost every turn, is left
 * out: its own tests use `availableActions`.
 */
export function turnActions(state: GameState, playerId: PlayerId): string[] {
  return availableActions(state, playerId).filter((type) => isTurnActionType(type) && type !== "declareBankruptcy");
}

/**
 * Everything the player can do now except trade actions and declaring
 * bankruptcy: tests of other rules needn't list them.
 */
export function actionsExceptTrade(state: GameState, playerId: PlayerId): string[] {
  return availableActions(state, playerId).filter((type) => !isTradeActionType(type) && type !== "declareBankruptcy");
}

/**
 * Give `playerId` every tile of a colour set (taking them from whoever had
 * them, with no buildings or mortgages). Changes `state`.
 */
export function giveSet(state: GameState, playerId: PlayerId, tileIndexes: number[]): GameState {
  for (const index of tileIndexes) state.properties[index] = { owner: playerId, buildings: 0, mortgaged: false };
  return state;
}

/** Freeze an object and everything inside it, so any attempt to change it throws. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}
