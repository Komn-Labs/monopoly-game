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
  isTurnActionType,
  randomSeed,
  rollDice,
  type CardDeck,
  type DiceRoll,
  type GameAction,
  type GameEvent,
  type GameSettings,
  type GameState,
  type NewPlayer,
  type TurnActionType,
} from "@game/shared";
import { newsAfter } from "../dialogs/offerInfo.js";
import { applyEventToView, hopPath, viewDifferences, withPosition } from "./eventQueue.js";
import { addToLog, logEntry, parseLog, startingLog, type LogEntry } from "./log.js";
import { startPause, type Pause } from "./pause.js";
import { vanRoute, type VanState } from "./policeVan.js";
import { playFanfare, startSiren } from "./sound.js";
import type { Viewer } from "./viewer.js";

export type { LogEntry } from "./log.js";

const STORAGE_KEY = "boardGame.localGame";
/** The log is saved on its own, so the saved game stays as the engine made it. */
const LOG_KEY = "boardGame.localGame.log";
/** 2: trade offers wait in the state (4.5). 3: debts (5.1). 4: winning (5.3). 5: jail rules (5.4). An older saved game is dropped. */
const SAVE_VERSION = 5;

const ROLL_MS = 600;
const FLICKER_MS = 80;
const STEP_MS = 160;
/** Long moves (cards sending you across the board) hop faster, to take at most this long. */
const MAX_MOVE_MS = 2400;
/** The police van drives a tile this fast, and waits this long to load the player. */
const VAN_STEP_MS = 85;
const VAN_PICKUP_MS = 600;
/** An auction ends this long after the last bid (or its start) unless someone ends it sooner. */
export const AUCTION_MS = 10000;
/** A drawn card stays up this long unless the player clicks OK first. */
export const CARD_MS = 6000;

/** The card on screen while playback waits for it to be read. */
export interface DrawnCard {
  playerId: string;
  deck: CardDeck;
  cardId: number;
}

interface SavedGame {
  version: number;
  seed: string;
  state: GameState;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drive the police van from the Jail to `pickup`, load the player, and drive
 * back, with the siren on. Returns false if playback was stopped on the way.
 */
async function fetchWithVan(
  pickup: number,
  playerId: string,
  setVan: (van: VanState | null) => void,
  stopped: () => boolean,
): Promise<boolean> {
  const { out, back } = vanRoute(pickup);
  const stopSiren = startSiren();
  try {
    for (const stop of out) {
      setVan({ ...stop, carrying: null });
      await wait(VAN_STEP_MS);
      if (stopped()) return false;
    }
    const last = out.at(-1);
    if (last) setVan({ ...last, carrying: playerId });
    await wait(VAN_PICKUP_MS);
    if (stopped()) return false;
    for (const stop of back) {
      setVan({ ...stop, carrying: playerId });
      await wait(VAN_STEP_MS);
      if (stopped()) return false;
    }
    return true;
  } finally {
    stopSiren();
    if (stopped()) setVan(null);
  }
}

/** `?seed=abc` in the address replays the same dice and cards. */
function urlSeed(): string | null {
  return new URLSearchParams(window.location.search).get("seed") || null;
}

/** A new game for these players. Throws `GameSetupError` if the engine refuses them. */
function newGame(players: NewPlayer[], settings?: GameSettings): SavedGame {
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
    return saved as SavedGame;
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
  startGame: (players: NewPlayer[]) => void;
}

/** What the game screen needs: a game in progress. */
export interface LocalGamePlaying {
  status: "playing";
  /** The player this screen plays: null on one screen, where it plays every player. */
  me: Viewer;
  /** The engine's state (the truth). */
  state: GameState;
  /** What the players see now; catches up with `state` as events play. */
  view: GameState;
  dice: DiceRoll;
  rolling: boolean;
  /** Events are playing: no actions until they finish. */
  busy: boolean;
  /** Turn actions (roll, buy, …) the current player can take now (none while busy). */
  available: TurnActionType[];
  log: LogEntry[];
  /** Goes up with each new game, so the screen starts afresh. */
  gameNumber: number;
  /** The game has just been won here: celebrate (not after a refresh). */
  celebrate: boolean;
  endCelebration: () => void;
  /** A new game at once, with the same players and settings. */
  playAgain: () => void;
  error: string | null;
  seed: string;
  /** A card just drawn: playback waits until it is dismissed (or times out). */
  card: DrawnCard | null;
  /** The police van, while it fetches a player from the Go to Jail tile. */
  van: VanState | null;
  dismissCard: () => void;
  /** How trade offers just ended, as sentences; cleared by a new offer or when the turn passes. */
  news: string[];
  dismissNews: () => void;
  /**
   * Take an action as the current player: a turn action by name ("roll") or a
   * whole action. In an auction anyone may bid: pass the bidder as `playerId`.
   */
  act: (action: TurnActionType | GameAction, playerId?: string) => Promise<void>;
  /** Leave this game and go back to the setup screen. */
  leaveGame: () => void;
}

export type LocalGame = LocalGameSetup | LocalGamePlaying;

export function useLocalGame(): LocalGame {
  const [game, setGame] = useState<SavedGame | null>(loadSavedGame);
  const [view, setView] = useState<GameState | null>(game?.state ?? null);
  const [lastPlayers, setLastPlayers] = useState<NewPlayer[]>([]);
  const [dice, setDice] = useState<DiceRoll>(game?.state.turn.lastRoll ?? [1, 1]);
  const [rolling, setRolling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>(() => (game ? loadSavedLog() : []));
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<DrawnCard | null>(null);
  const [van, setVan] = useState<VanState | null>(null);
  const [news, setNews] = useState<string[]>([]);

  // Refs give the async playback current values. `playback` changes whenever
  // playback must stop (new game, page closed); a running loop then exits.
  const gameRef = useRef<SavedGame | null>(game);
  gameRef.current = game;
  const busyRef = useRef(false);
  const playback = useRef(0);
  const [gameNumber, setGameNumber] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const logId = useRef(Math.max(0, ...log.map((entry) => entry.id)));
  const cardPause = useRef<Pause | null>(null);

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

  useEffect(
    () => () => {
      playback.current++;
      cardPause.current?.dismiss();
    },
    [],
  );

  const addLog = useCallback((event: GameEvent, state: GameState) => {
    const entry = logEntry(event, state, logId.current + 1);
    if (!entry) return;
    logId.current = entry.id;
    setLog((entries) => addToLog(entries, entry));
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

        // Sent to jail from the Go to Jail tile: the police van fetches the player first.
        if (event.type === "wentToJail" && event.reason === "goToJailTile" && !reduceMotion) {
          const pickup = shown.players.find((p) => p.id === event.playerId)?.position;
          if (pickup !== undefined && !(await fetchWithVan(pickup, event.playerId, setVan, stopped))) return false;
        }

        addLog(event, shown);
        shown = applyEventToView(shown, event);
        setVan(null);
        setView(shown);

        // Show the card and hold its effects (the events after it) until it's read.
        if (event.type === "drewCard") {
          const pause = startPause(CARD_MS);
          cardPause.current = pause;
          setCard({ playerId: event.playerId, deck: event.deck, cardId: event.cardId });
          await pause.done;
          cardPause.current = null;
          if (stopped()) return false;
          setCard(null);
        }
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
    async (request: TurnActionType | GameAction, actingPlayerId?: string) => {
      const action: GameAction = typeof request === "string" ? { type: request } : request;
      const current = gameRef.current;
      if (busyRef.current || !current) return;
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

      busyRef.current = true;
      setBusy(true);
      const finished = await play(before, result.events, result.state);
      if (finished) {
        setNews((old) => newsAfter(old, result.events, result.state));
        busyRef.current = false;
        setBusy(false);
        if (result.events.some((e) => e.type === "gameOver")) {
          setCelebrate(true);
          playFanfare();
        }
      }
    },
    [play],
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
  const switchTo = useCallback((next: SavedGame | null) => {
    playback.current++; // stop any playback in progress
    cardPause.current?.dismiss();
    setCard(null);
    setNews([]);
    setCelebrate(false);
    setGameNumber((n) => n + 1);
    gameRef.current = next;
    busyRef.current = false;
    setGame(next);
    setView(next?.state ?? null);
    setDice([1, 1]);
    setRolling(false);
    setBusy(false);
    const fresh = next ? startingLog(next.state) : [];
    logId.current = fresh.length;
    setLog(fresh);
    setError(null);
  }, []);

  const playAgain = useCallback(() => {
    const state = gameRef.current?.state;
    if (!state) return;
    const players = state.players.map(({ id, name, color }) => ({ id, name, color }));
    switchTo(newGame(players, state.settings));
  }, [switchTo]);

  const endCelebration = useCallback(() => setCelebrate(false), []);
  const dismissCard = useCallback(() => cardPause.current?.dismiss(), []);
  const dismissNews = useCallback(() => setNews([]), []);

  const startGame = useCallback((players: NewPlayer[]) => switchTo(newGame(players)), [switchTo]);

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
    dice,
    rolling,
    busy,
    available,
    log,
    gameNumber,
    celebrate,
    endCelebration,
    playAgain,
    error,
    seed: game.seed,
    card,
    van,
    dismissCard,
    news,
    dismissNews,
    act,
    leaveGame,
  };
}
