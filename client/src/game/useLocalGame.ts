/**
 * Runs a hot-seat game in this browser with the real engine.
 *
 * The engine's state is the truth. After each action the hook plays the
 * returned events on a separate "view" (dice shake, tile-by-tile moves, cash
 * changes), then replaces the view with the truth. All rules come from
 * `availableActions` and `applyAction`; this file only animates.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyAction,
  availableActions,
  createGame,
  getCurrentPlayer,
  randomSeed,
  rollDice,
  type DiceRoll,
  type GameAction,
  type GameActionType,
  type GameEvent,
  type GameState,
  type NewPlayer,
} from "@game/shared";
import { describeEvent } from "./describeEvent.js";
import { applyEventToView, hopPath, viewDifferences, withPosition } from "./eventQueue.js";

export interface LogEntry {
  id: number;
  text: string;
  color: string;
}

/** Used until the setup screen (step 2.2) lets players choose. */
const DEFAULT_PLAYERS: NewPlayer[] = [
  { id: "p1", name: "Red", color: "#ef4444" },
  { id: "p2", name: "Blue", color: "#3b82f6" },
];

const STORAGE_KEY = "boardGame.localGame";
const SAVE_VERSION = 1;

const ROLL_MS = 600;
const FLICKER_MS = 80;
const STEP_MS = 160;
/** Long moves (cards sending you across the board) hop faster, to take at most this long. */
const MAX_MOVE_MS = 2400;
const MAX_LOG = 8;

interface SavedGame {
  version: number;
  seed: string;
  state: GameState;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `?seed=abc` in the address replays the same dice and cards. */
function urlSeed(): string | null {
  return new URLSearchParams(window.location.search).get("seed") || null;
}

function newGame(): SavedGame {
  const seed = urlSeed() ?? randomSeed();
  return { version: SAVE_VERSION, seed, state: createGame({ players: DEFAULT_PLAYERS, seed }) };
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
    return saved as SavedGame;
  } catch (error) {
    console.warn("Discarding a saved game that can't be loaded:", error);
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function saveGame(game: SavedGame): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch (error) {
    console.warn("Couldn't save the game:", error);
  }
}

function loadOrCreate(): SavedGame {
  return loadSavedGame() ?? newGame();
}

export function useLocalGame() {
  const [game, setGame] = useState<SavedGame>(loadOrCreate);
  const [view, setView] = useState<GameState>(game.state);
  const [dice, setDice] = useState<DiceRoll>(game.state.turn.lastRoll ?? [1, 1]);
  const [rolling, setRolling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Refs give the async playback current values. `playback` changes whenever
  // playback must stop (new game, page closed); a running loop then exits.
  const gameRef = useRef(game);
  gameRef.current = game;
  const busyRef = useRef(false);
  const playback = useRef(0);
  const logId = useRef(0);

  useEffect(() => {
    console.info(`Game seed: ${game.seed} (add ?seed=${game.seed} to the address to replay it)`);
  }, [game.seed]);

  // Saved after every action, so a refresh doesn't lose the game.
  useEffect(() => {
    saveGame(game);
  }, [game]);

  useEffect(
    () => () => {
      playback.current++;
    },
    [],
  );

  const addLog = useCallback((event: GameEvent, state: GameState) => {
    const described = describeEvent(event, state);
    if (!described) return;
    const color = state.players.find((p) => p.id === described.playerId)?.color ?? "#9aa1b2";
    setLog((entries) => [{ id: ++logId.current, text: described.text, color }, ...entries].slice(0, MAX_LOG));
  }, []);

  /** Animate `events` from `before` to `after`. Returns false if playback was stopped. */
  const play = useCallback(
    async (before: GameState, events: GameEvent[], after: GameState): Promise<boolean> => {
      const run = ++playback.current;
      const stopped = () => run !== playback.current;
      const reduceMotion = prefersReducedMotion();
      let shown = before;

      for (const event of events) {
        if (event.type === "diceRolled" && !reduceMotion) {
          setRolling(true);
          for (let t = 0; t < ROLL_MS; t += FLICKER_MS) {
            setDice(rollDice()); // just for show: the real dice come from the engine
            await wait(FLICKER_MS);
            if (stopped()) return false;
          }
          setRolling(false);
        }
        if (event.type === "diceRolled") setDice(event.dice);

        if (event.type === "moved" && !reduceMotion) {
          const path = hopPath(event.from, event.steps);
          const stepMs = Math.min(STEP_MS, MAX_MOVE_MS / Math.max(path.length, 1));
          for (const position of path) {
            await wait(stepMs);
            if (stopped()) return false;
            shown = withPosition(shown, event.playerId, position);
            setView(shown);
          }
        }

        addLog(event, shown);
        shown = applyEventToView(shown, event);
        setView(shown);
      }

      if (import.meta.env.DEV) {
        const diffs = viewDifferences(shown, after);
        if (diffs.length > 0) console.warn("The events don't explain the new state (is an event missing?)", diffs);
      }
      setView(after);
      return true;
    },
    [addLog],
  );

  const act = useCallback(
    async (type: GameActionType) => {
      if (busyRef.current) return;
      const before = gameRef.current.state;
      const playerId = getCurrentPlayer(before).id;

      let result;
      try {
        result = applyAction(before, playerId, { type } as GameAction);
      } catch (thrown) {
        console.error("The engine failed:", thrown);
        setError(`Something went wrong: ${thrown instanceof Error ? thrown.message : String(thrown)}`);
        return;
      }
      if (!result.ok) {
        console.error(`Action "${type}" was rejected (${result.code}): ${result.reason}`);
        setError(result.reason);
        return;
      }

      setError(null);
      const next = { ...gameRef.current, state: result.state };
      gameRef.current = next;
      setGame(next);

      busyRef.current = true;
      setBusy(true);
      const finished = await play(before, result.events, result.state);
      if (finished) {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [play],
  );

  const startNewGame = useCallback(() => {
    playback.current++; // stop any playback in progress
    localStorage.removeItem(STORAGE_KEY);
    const fresh = newGame();
    gameRef.current = fresh;
    busyRef.current = false;
    setGame(fresh);
    setView(fresh.state);
    setDice([1, 1]);
    setRolling(false);
    setBusy(false);
    setLog([]);
    setError(null);
  }, []);

  const state = game.state;
  const available = busy ? [] : availableActions(state, getCurrentPlayer(state).id);

  return { state, view, dice, rolling, busy, available, log, error, seed: game.seed, act, startNewGame };
}
