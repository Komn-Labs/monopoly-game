/**
 * Online play, as every browser runs it (SPEC.md Part 2, C). The server orders
 * the moves and attaches a fresh random value to each; every browser starts
 * the same game from the `GameStart` and applies the moves in order with
 * `applyMove`, so all browsers have the same game after every move.
 */
import { applyAction } from "./applyAction.js";
import type { ActionResult } from "./actions.js";
import { MAX_PLAYERS, MIN_PLAYERS, STARTING_CASH_CHOICES, type GameSettings } from "./config.js";
import { GameSetupError, createGame } from "./createGame.js";
import type { GameStart, Move } from "./protocol.js";
import { seedRng } from "./rng.js";
import { isThemeId } from "./themes.js";
import type { GameState } from "./types.js";
import { plainMoney } from "./words.js";

/** The game every browser starts from: the seats in turn order, the settings and the seed. */
export function startOnlineGame(start: GameStart): GameState {
  return createGame({ players: start.seats, settings: start.settings, seed: start.seed });
}

/**
 * Apply one move from the server. The game's generator is first seeded from
 * the move's random value, so the dice and cards this move needs come from a
 * number nobody knew before the server sent it, and the state never predicts
 * them. A move the rules refuse is refused the same way in every browser, and
 * the caller keeps the state it had.
 */
export function applyMove(state: GameState, move: Move): ActionResult {
  return applyAction({ ...state, rng: seedRng(`move ${move.random}`) }, move.playerId, move.action);
}

const SETTING_TYPES: Record<keyof GameSettings, "number" | "boolean" | "string"> = {
  maxPlayers: "number",
  startingCash: "number",
  auctions: "boolean",
  doubleRentOnFullSet: "boolean",
  holidayPot: "boolean",
  collectRentInJail: "boolean",
  themeId: "string",
};

/** Whether `value` is a set of changes to the settings: only known settings, each of the right type. */
export function isSettingsChange(value: unknown): value is Partial<GameSettings> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, setting]) => Object.hasOwn(SETTING_TYPES, key) && typeof setting === SETTING_TYPES[key as keyof GameSettings],
  );
}

/**
 * Why these settings can't be used online (for the player), or null if they
 * can: each must be one the room's host may choose. The server checks this
 * when the host changes them, and again for a copy of a game restored after a
 * restart.
 */
export function onlineSettingsProblem(settings: Partial<GameSettings>): string | null {
  if (!isSettingsChange(settings)) return "Those settings aren't valid";
  const { maxPlayers, startingCash, themeId } = settings;
  if (maxPlayers !== undefined && !(Number.isInteger(maxPlayers) && maxPlayers >= MIN_PLAYERS && maxPlayers <= MAX_PLAYERS)) {
    return `Max players must be a whole number from ${MIN_PLAYERS} to ${MAX_PLAYERS}`;
  }
  if (startingCash !== undefined && !STARTING_CASH_CHOICES.includes(startingCash)) {
    return `Starting cash must be one of ${STARTING_CASH_CHOICES.map(plainMoney).join(", ")}`;
  }
  if (themeId !== undefined && !isThemeId(themeId)) return "That theme doesn't exist";
  return null;
}

/**
 * Why a game can't start from these seats and settings (for the player), or
 * null if it can. The server checks this before sending `game:started`, so no
 * browser is sent a game it can't create.
 */
export function gameStartProblem(start: GameStart): string | null {
  const problem = onlineSettingsProblem(start.settings);
  if (problem) return problem;
  try {
    startOnlineGame(start);
    return null;
  } catch (error) {
    if (error instanceof GameSetupError) return error.message;
    throw error;
  }
}
