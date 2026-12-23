/**
 * Runs a hot-seat game in this browser with the real engine.
 *
 * The engine's state is the truth. After each action `usePlayback` plays the
 * returned events on a separate "view", then replaces the view with the
 * truth. All rules come from `availableActions` and `applyAction`; this file
 * keeps the game, saves it, and runs the auction countdown.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyAction,
  availableActions,
  createGame,
  getCurrentPlayer,
  isTurnActionType,
  knownTheme,
  randomSeed,
  type GameAction,
  type GameSettings,
  type GameState,
  type NewPlayer,
  type ThemeId,
  type TurnActionType,
} from "@game/shared";
import type { GamePlaying } from "./gamePlaying.js";
import { parseLog, startingLog, type LogEntry } from "./log.js";
import { AUCTION_MS, usePlayback } from "./usePlayback.js";

export type { LogEntry } from "./log.js";

export { AUCTION_MS, CARD_MS } from "./usePlayback.js";

const STORAGE_KEY = "boardGame.localGame";
/** The log is saved on its own, so the saved game stays as the engine made it. */
const LOG_KEY = "boardGame.localGame.log";
/** 2: trade offers wait in the state (4.5). 3: debts (5.1). 4: winning (5.3). 5: jail rules (5.4). 8: the theme. 9: the bot flag (12.4). An older saved game is dropped. */
const SAVE_VERSION = 9;

interface SavedGame {
  version: number;
  seed: string;
  state: GameState;
}

/** `?seed=abc` in the address replays the same dice and cards. */
function urlSeed(): string | null {
  return new URLSearchParams(window.location.search).get("seed") || null;
}

/** A new game for these players. Throws `GameSetupError` if the engine refuses them. */
function newGame(players: NewPlayer[], settings?: Partial<GameSettings>): SavedGame {
  const seed = urlSeed() ?? randomSeed();
  return { version: SAVE_VERSION, seed, state: createGame({ players, settings, seed }) };
}

/** The saved game, if there is one this version can use and it matches any seed in the URL. */
function loadSavedGame(): SavedGame | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<SavedGame>;
    const state = saved.state;
    const usable =
      saved.version === SAVE_VERSION &&
      typeof saved.seed === "string" &&
      Array.isArray(state?.players) &&
      typeof state?.turn?.stage?.type === "string" &&
      typeof state?.properties === "object" &&
      Array.isArray(state?.rng);
    if (!usable) throw new Error("unexpected format");
    const seed = urlSeed();
    if (seed && seed !== saved.seed) return null;
    // A game saved in a theme that is gone (General, removed 22 December 2026) goes on in the default one.
    const settings = { ...saved.state!.settings, themeId: knownTheme(saved.state!.settings?.themeId) };
    return { ...saved, state: { ...saved.state!, settings } } as SavedGame;
  } catch (error) {
    console.warn("Discarding a saved game that can't be loaded:", error);
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

/** The saved log for the saved game, or an empty log. */
function loadSavedLog(): LogEntry[] {
  try {
    return parseLog(JSON.parse(localStorage.getItem(LOG_KEY) ?? "null"));
  } catch {
    return [];
  }
}

function saveGame(game: SavedGame): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch (error) {
    console.warn("Couldn't save the game:", error);
  }
}

/** What the setup screen needs: no game yet. */
export interface LocalGameSetup {
  status: "setup";
  /** Players of the game just left, to fill in the form again. */
  lastPlayers: NewPlayer[];
  /** Start a game. Throws `GameSetupError` (with a readable message) if the engine refuses the players. */
  startGame: (players: NewPlayer[], themeId: ThemeId) => void;
}

/** What the game screen needs: a game in progress (on one screen, `me` is null and `seed` is set). */
export type LocalGamePlaying = GamePlaying;

export type LocalGame = LocalGameSetup | LocalGamePlaying;

export function useLocalGame(): LocalGame {
  const [game, setGame] = useState<SavedGame | null>(loadSavedGame);
  const [lastPlayers, setLastPlayers] = useState<NewPlayer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [gameNumber, setGameNumber] = useState(0);
  const playback = usePlayback(game?.state ?? null, () => (game ? loadSavedLog() : []), null);
  const { view, busy, log, enqueue, reset, isBusy } = playback;

  // A ref gives the async action the current game.
  const gameRef = useRef<SavedGame | null>(game);
  gameRef.current = game;

  useEffect(() => {
    if (game) console.info(`Game seed: ${game.seed} (add ?seed=${game.seed} to the address to replay it)`);
  }, [game?.seed]);

  // Saved after every action, so a refresh doesn't lose the game.
  useEffect(() => {
    if (game) saveGame(game);
    else localStorage.removeItem(STORAGE_KEY);
  }, [game]);

  // The log is saved as it grows (a refresh mid-move keeps the entries played so far).
  useEffect(() => {
    try {
      if (gameRef.current) localStorage.setItem(LOG_KEY, JSON.stringify(log));
      else localStorage.removeItem(LOG_KEY);
    } catch (error) {
      console.warn("Couldn't save the log:", error);
    }
  }, [log]);

  const act = useCallback(
    async (request: TurnActionType | GameAction, actingPlayerId?: string) => {
      const action: GameAction = typeof request === "string" ? { type: request } : request;
      const current = gameRef.current;
      if (isBusy() || !current) return;
      const before = current.state;
      const playerId = actingPlayerId ?? getCurrentPlayer(before).id;

      let result;
      try {
        result = applyAction(before, playerId, action);
      } catch (thrown) {
        console.error("The engine failed:", thrown);
        setError(`Something went wrong: ${thrown instanceof Error ? thrown.message : String(thrown)}`);
        return;
      }
      if (!result.ok) {
        console.error(`Action ${JSON.stringify(action)} was rejected (${result.code}): ${result.reason}`);
        setError(result.reason);
        return;
      }

      setError(null);
      const next = { ...current, state: result.state };
      gameRef.current = next;
      setGame(next);
      enqueue(before, result.events, result.state);
    },
    [enqueue, isBusy],
  );

  // The auction countdown: AUCTION_MS after the auction opens or the last bid, the auction closes.
  // The engine has no clock; it only closes when it is told to. Events playing (a bid) restart it.
  const actRef = useRef(act);
  actRef.current = act;
  const auctionStage = game?.state.turn.stage;
  const auctionKey =
    auctionStage?.type === "auction" && !busy
      ? `${auctionStage.tileIndex}:${auctionStage.highBid}:${auctionStage.highBidderId}`
      : null;
  useEffect(() => {
    if (!auctionKey) return;
    const timer = setTimeout(() => void actRef.current({ type: "closeAuction" }), AUCTION_MS);
    return () => clearTimeout(timer);
  }, [auctionKey]);

  /** Show `next` (or the setup screen for null) with nothing playing and a fresh log. */
  const switchTo = useCallback(
    (next: SavedGame | null) => {
      setGameNumber((n) => n + 1);
      gameRef.current = next;
      setGame(next);
      reset(next?.state ?? null, next ? startingLog(next.state) : []);
      setError(null);
    },
    [reset],
  );

  const playAgain = useCallback(() => {
    const state = gameRef.current?.state;
    if (!state) return;
    const players = state.players.map(({ id, name, color }) => ({ id, name, color }));
    switchTo(newGame(players, state.settings));
  }, [switchTo]);

  const startGame = useCallback((players: NewPlayer[], themeId: ThemeId) => switchTo(newGame(players, { themeId })), [switchTo]);

  const leaveGame = useCallback(() => {
    const players = gameRef.current?.state.players ?? [];
    setLastPlayers(players.map(({ id, name, color }) => ({ id, name, color })));
    switchTo(null);
  }, [switchTo]);

  if (!game || !view) return { status: "setup", lastPlayers, startGame };

  const state = game.state;
  const available = busy ? [] : availableActions(state, getCurrentPlayer(state).id).filter(isTurnActionType);
  return {
    status: "playing",
    me: null,
    state,
    view,
    dice: playback.dice,
    rolling: playback.rolling,
    tumble: playback.tumble,
    busy,
    available,
    log,
    gameNumber,
    celebrate: playback.celebrate,
    endCelebration: playback.endCelebration,
    playAgain,
    error,
    seed: game.seed,
    card: playback.card,
    van: playback.van,
    travel: playback.travel,
    effects: playback.effects,
    news: playback.news,
    dismissNews: playback.dismissNews,
    act,
    leaveGame,
  };
}
