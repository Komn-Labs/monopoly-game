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
  GameSetupError,
  knownTheme,
  newBotMemory,
  randomPersonality,
  randomSeed,
  rememberEvents,
  type GameAction,
  type BotMemory,
  type BotPersonality,
  type GameSettings,
  type GameState,
  type NewPlayer,
  type PlayerId,
  type ThemeId,
  type TurnActionType,
} from "@game/shared";
import type { GamePlaying } from "./gamePlaying.js";
import { parseLog, startingLog, type LogEntry } from "./log.js";
import { AUCTION_MS, usePlayback } from "./usePlayback.js";
import { useLocalBots } from "./useLocalBots.js";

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
  /** The style and skill of each bot, by player id. Left out in a game saved before bots (none). */
  bots?: Record<PlayerId, BotPersonality>;
}

/** `?seed=abc` in the address replays the same dice and cards. */
function urlSeed(): string | null {
  return new URLSearchParams(window.location.search).get("seed") || null;
}

/** A new game for these players. Throws `GameSetupError` if the engine refuses them. */
function newGame(players: NewPlayer[], settings?: Partial<GameSettings>, personalities?: Record<PlayerId, BotPersonality>): SavedGame {
  if (players.length > 0 && players.every((p) => p.bot)) throw new GameSetupError("A game needs at least one person to play it");
  const seed = urlSeed() ?? randomSeed();
  // Each bot gets a style and a skill at random (its own random, not the game's).
  const bots: Record<PlayerId, BotPersonality> = {};
  for (const player of players) if (player.bot) bots[player.id] = personalities?.[player.id] ?? randomPersonality(Math.random);
  return { version: SAVE_VERSION, seed, state: createGame({ players, settings, seed }), bots };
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
    // The bots of the game: only for players the state marks as bots (a game saved before bots has none).
    const bots: Record<PlayerId, BotPersonality> = {};
    for (const player of saved.state!.players) if (player.bot && saved.bots?.[player.id]) bots[player.id] = saved.bots[player.id]!;
    return { ...saved, state: { ...saved.state!, settings }, bots } as SavedGame;
  } catch (error) {
    console.warn("Discarding a saved game that can't be loaded:", error);
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

/** The colours of the saved game's players, if there is one: their pictures are fetched before it goes on (App.tsx). */
export const savedColors = (): string[] => loadSavedGame()?.state.players.map((player) => player.color) ?? [];

/** Whether someone plays on one screen on this device. */
export const hasSavedGame = (): boolean => loadSavedGame() !== null;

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

const NO_BOTS: Record<PlayerId, BotPersonality> = {};

/**
 * The one person playing, when the rest are bots: the screen then plays that
 * player, as it does online (their turn, their offers, their bids). With
 * several people on one screen, or none marked as a bot, it is null: the
 * screen plays everyone.
 */
function singlePerson(state: GameState): PlayerId | null {
  if (!state.players.some((p) => p.bot)) return null;
  const people = state.players.filter((p) => !p.bot);
  return people.length === 1 ? people[0]!.id : null;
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
  // What each bot remembers of its own trade offers (trading.ts). Not saved: after a reload it starts afresh.
  const memories = useRef(new Map<PlayerId, BotMemory>());

  useEffect(() => {
    if (game) console.info(`Game seed: ${game.seed} (add ?seed=${game.seed} to the address to replay it)`);
  }, [game?.seed]);

  // Saved after every action, so a refresh doesn't lose the game.
  useEffect(() => {
    if (game) saveGame(game);
    else localStorage.removeItem(STORAGE_KEY);
    savedGame.current = game;
  }, [game]);

  // And when the page is hidden or leaves (an app switched away from may be closed by the phone before it is seen
  // again, with no later chance to save), if anything is still unsaved: what this screen holds and has not saved.
  // Never a game that is only as it was loaded: another tab of the same browser may have played on since (13.4).
  const savedGame = useRef<SavedGame | null>(game);
  const logRef = useRef(log);
  logRef.current = log;
  const savedLog = useRef<LogEntry[]>(log);
  useEffect(() => {
    const save = () => {
      const now = gameRef.current;
      if (!now) return;
      if (now !== savedGame.current) {
        saveGame(now);
        savedGame.current = now;
      }
      if (logRef.current !== savedLog.current) {
        try {
          localStorage.setItem(LOG_KEY, JSON.stringify(logRef.current));
          savedLog.current = logRef.current;
        } catch (error) {
          console.warn("Couldn't save the log:", error);
        }
      }
    };
    const hidden = () => document.visibilityState === "hidden" && save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  // The log is saved as it grows (a refresh mid-move keeps the entries played so far).
  useEffect(() => {
    try {
      if (gameRef.current) localStorage.setItem(LOG_KEY, JSON.stringify(log));
      else localStorage.removeItem(LOG_KEY);
      savedLog.current = log;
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
      // With one person at the screen (the rest are bots) it plays that person; with several it plays whoever's turn it is.
      const playerId = actingPlayerId ?? singlePerson(before) ?? getCurrentPlayer(before).id;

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
      // The bots learn what happened to their offers.
      for (const id of Object.keys(current.bots ?? {})) {
        if (!memories.current.has(id)) memories.current.set(id, newBotMemory());
        rememberEvents(memories.current.get(id)!, id, result.events, before.turn.number);
      }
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

  // The bots play by themselves, a person's pause after each thing on the screen has finished.
  useLocalBots(game?.state ?? null, busy, game?.bots ?? NO_BOTS, memories.current, (action, playerId) => actRef.current(action, playerId));

  /** Show `next` (or the setup screen for null) with nothing playing and a fresh log. */
  const switchTo = useCallback(
    (next: SavedGame | null) => {
      setGameNumber((n) => n + 1);
      gameRef.current = next;
      memories.current = new Map();
      setGame(next);
      reset(next?.state ?? null, next ? startingLog(next.state) : []);
      setError(null);
    },
    [reset],
  );

  const playAgain = useCallback(() => {
    const state = gameRef.current?.state;
    if (!state) return;
    const players = state.players.map(({ id, name, color, bot }) => ({ id, name, color, ...(bot ? { bot } : {}) }));
    switchTo(newGame(players, state.settings, gameRef.current?.bots));
  }, [switchTo]);

  const startGame = useCallback((players: NewPlayer[], themeId: ThemeId) => switchTo(newGame(players, { themeId })), [switchTo]);

  const leaveGame = useCallback(() => {
    const players = gameRef.current?.state.players ?? [];
    setLastPlayers(players.map(({ id, name, color, bot }) => ({ id, name, color, ...(bot ? { bot } : {}) })));
    switchTo(null);
  }, [switchTo]);

  if (!game || !view) return { status: "setup", lastPlayers, startGame };

  const state = game.state;
  // No buttons on a bot's turn: it plays by itself.
  const botsTurn = getCurrentPlayer(state).bot === true;
  const available = busy || botsTurn ? [] : availableActions(state, getCurrentPlayer(state).id).filter(isTurnActionType);
  return {
    status: "playing",
    me: singlePerson(state),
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
