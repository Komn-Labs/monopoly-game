/**
 * Plays the engine's events on a separate "view" of the game: dice rolls,
 * tile-by-tile moves, the police van, cards that wait to be read (`playMove.ts`), cash
 * changes, the short effects of `effects.ts` and the sounds of `sounds.ts`. The engine's state stays the truth; when a move's events are
 * played, the view becomes that state. Moves are played one after another, in
 * the order they are given, so an online game can hand them over as they
 * arrive. Used by the local and the online game alike.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DiceRoll, GameEvent, GameState } from "@game/shared";
import type { Travel } from "../board/travel.js";
import { newsAfter } from "../dialogs/offerInfo.js";
import type { Tumble } from "./diceTumble.js";
import { jailerTrip } from "./jailer.js";
import { EFFECT_MS, effectsOf, type Effect } from "./effects.js";
import { viewDifferences } from "./eventQueue.js";
import { addToLog, logEntry, type LogEntry } from "./log.js";
import { playMove, type Message, type PlayedMove } from "./playMove.js";
import type { VanOut } from "./policeVan.js";
import { hush, playDice, playDiceDown, playSound, startJailerSound, startVanSound } from "./sound.js";
import { soundOf } from "./sounds.js";
import { Timeline } from "./timeline.js";
import { unplayed } from "./unplayed.js";
import { screenThemeNow } from "./usePhoneLayout.js";
import type { Viewer } from "./viewer.js";
import { LOOKS } from "../themes/ThemeRoot.js";

/** An auction ends this long after the last bid (or its start): the same time the server uses online. */
export { AUCTION_MS } from "@game/shared";
export { CARD_MS } from "./playMove.js";

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A move waiting to be played, and when it came: one that had to wait begins as the last one ends. */
interface QueuedMove extends PlayedMove {
  at: number;
}

export interface Playback {
  /** What the players see now; catches up with the truth as events play. Null with no game. */
  view: GameState | null;
  dice: DiceRoll;
  rolling: boolean;
  /** How each die is moving while they roll. */
  tumble: Tumble | null;
  /** Events are playing (or waiting to): no actions until they finish. */
  busy: boolean;
  log: LogEntry[];
  /** A card just drawn, or another message: playback waits `CARD_MS` for it to be read. */
  card: Message | null;
  /** The police van, while it fetches a player from the Go to Jail tile. */
  van: VanOut | null;
  /** A piece with legs on its way to its tile. */
  travel: Travel | null;
  /** Money in flight and tiles just bought, built on and so on; each goes by itself. */
  effects: Effect[];
  /** How trade offers just ended, as sentences; cleared by a new offer or when the turn passes. */
  news: string[];
  /** The game has just been won here: celebrate (not after a refresh). */
  celebrate: boolean;
  dismissNews: () => void;
  endCelebration: () => void;
  /** Play a move's events after the ones already playing. */
  enqueue: (before: GameState, events: GameEvent[], after: GameState) => void;
  /** Take these moves in at once, with no playing: what a page does with the moves it got while hidden or away. */
  catchUp: (moves: ReadonlyArray<{ events: GameEvent[]; after: GameState }>) => void;
  /** Show `state` (or no game) with nothing playing, and this log. */
  reset: (state: GameState | null, log: LogEntry[]) => void;
  /** Whether events are playing right now, for code that can't wait for a render. */
  isBusy: () => boolean;
}

/** `me` is the player this screen plays (null: all of them): it decides which sounds are for them. */
export function usePlayback(initialState: GameState | null, initialLog: () => LogEntry[], me: Viewer): Playback {
  // Read inside playback, which outlives a render.
  const viewer = useRef(me);
  viewer.current = me;
  const [view, setView] = useState<GameState | null>(initialState);
  const [dice, setShownDice] = useState<DiceRoll>(initialState?.turn.lastRoll ?? [1, 1]);
  // What the dice show now, for a roll to start from: read inside playback, which a render can't wait for.
  const shownDice = useRef(dice);
  const setDice = useCallback((roll: DiceRoll) => {
    shownDice.current = roll;
    setShownDice(roll);
  }, []);
  const [tumble, setTumble] = useState<Tumble | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>(initialLog);
  const [card, setCard] = useState<Message | null>(null);
  const [van, setVan] = useState<VanOut | null>(null);
  const [travel, setTravel] = useState<Travel | null>(null);
  const [news, setNews] = useState<string[]>([]);
  const [effects, setEffects] = useState<Effect[]>([]);
  const [celebrate, setCelebrate] = useState(false);

  // `playback` changes whenever playback must stop (a reset, the page closed); a running loop then exits.
  const playback = useRef(0);
  const queue = useRef<QueuedMove[]>([]);
  const running = useRef(false);
  /** The move being played, and how many of its events are in the log already (for a jump to the end). */
  const inflight = useRef<QueuedMove | null>(null);
  const inflightLogged = useRef(0);
  const logId = useRef(Math.max(0, ...log.map((entry) => entry.id)));
  /** When the last move ended: the next one begins no earlier. */
  const lastEnd = useRef(0);
  const effectId = useRef(0);
  const effectTimers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const clearEffects = useCallback(() => {
    effectTimers.current.forEach(clearTimeout);
    effectTimers.current.clear();
    setEffects([]);
  }, []);

  /** Show an event's effects for a moment; playback doesn't wait for them. */
  const showEffects = useCallback((event: GameEvent, shown: GameState) => {
    const added = effectsOf(event, shown).map((effect) => ({ ...effect, id: ++effectId.current }));
    if (added.length === 0) return;
    setEffects((old) => [...old, ...added]);
    const timer = setTimeout(() => {
      effectTimers.current.delete(timer);
      setEffects((old) => old.filter((effect) => !added.includes(effect)));
    }, EFFECT_MS);
    effectTimers.current.add(timer);
  }, []);

  useEffect(
    () => () => {
      playback.current++;
      effectTimers.current.forEach(clearTimeout);
    },
    [],
  );

  const addLog = useCallback((event: GameEvent, state: GameState) => {
    const entry = logEntry(event, state, logId.current + 1);
    if (!entry) return;
    logId.current = entry.id;
    setLog((entries) => addToLog(entries, entry));
  }, []);

  /** Plays one move on this screen. Returns false if playback was stopped. */
  const play = useCallback(
    async (move: PlayedMove, time: Timeline, stopped: () => boolean): Promise<boolean> => {
      const shown = await playMove(
        move,
        {
          shownDice: () => shownDice.current,
          dice: setDice,
          tumble: setTumble,
          view: setView,
          travel: setTravel,
          van: setVan,
          message: setCard,
          event: (event, view) => {
            inflightLogged.current++;
            addLog(event, view);
            showEffects(event, view);
            const sound = soundOf(event, viewer.current);
            if (sound) playSound(sound);
          },
          sound: playSound,
          diceSound: (tumble) => (tumble ? playDice(tumble) : playDiceDown()),
          vanSound: (trip) =>
            LOOKS[screenThemeNow(move.after.settings.themeId)].fetches.who === "van" ? startVanSound() : startJailerSound(jailerTrip(trip), prefersReducedMotion()),
          stopped,
          reducedMotion: prefersReducedMotion(),
        },
        time,
      );
      if (!shown) return false;
      if (import.meta.env.DEV) {
        const diffs = viewDifferences(shown, move.after);
        if (diffs.length > 0) console.warn("The events don't explain the new state (is an event missing?)", diffs);
      }
      setView(move.after);
      return true;
    },
    [addLog, setDice, showEffects],
  );

  /** Plays the queued moves one by one until none are left. */
  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    const round = playback.current;
    const stopped = () => round !== playback.current;
    while (queue.current.length > 0) {
      const move = queue.current.shift()!;
      const time = new Timeline(Math.max(move.at, lastEnd.current));
      inflight.current = move;
      inflightLogged.current = 0;
      if (!(await play(move, time, stopped))) return; // stopped by a reset, which cleared the queue
      inflight.current = null;
      lastEnd.current = time.end;
      setNews((old) => newsAfter(old, move.events, move.after));
      if (move.events.some((e) => e.type === "gameOver")) {
        setCelebrate(true);
        playSound("win");
      }
    }
    running.current = false;
    setBusy(false);
  }, [play]);

  const enqueue = useCallback(
    (before: GameState, events: GameEvent[], after: GameState) => {
      queue.current.push({ before, events, after, at: performance.now() });
      void run();
    },
    [run],
  );

  const catchUp = useCallback(
    (taken: ReadonlyArray<{ events: GameEvent[]; after: GameState }>) => {
      let moves = [...taken];
      const last = moves.at(-1);
      if (!last) return;
      // What was playing, and what was waiting to, is over: the screen goes to where the game is now, with
      // the log and the news holding what it had not yet shown of them.
      moves = [...unplayed(inflight.current, inflightLogged.current, queue.current), ...moves];
      inflight.current = null;
      playback.current++;
      queue.current = [];
      running.current = false;
      lastEnd.current = 0;
      setCard(null);
      setVan(null);
      setTravel(null);
      clearEffects();
      hush();
      setTumble(null);
      setBusy(false);
      for (const { events, after } of moves) for (const event of events) addLog(event, after);
      setNews((old) => moves.reduce((news, move) => newsAfter(news, move.events, move.after), old));
      setView(last.after);
      setDice(last.after.turn.lastRoll ?? [1, 1]);
    },
    [addLog, clearEffects, setDice],
  );

  const reset = useCallback((state: GameState | null, fresh: LogEntry[]) => {
    playback.current++; // stop any playback in progress
    // Nor is the move that was playing left over: the fresh log has it already, and `catchUp` would tell it again.
    inflight.current = null;
    queue.current = [];
    running.current = false;
    lastEnd.current = 0;
    setCard(null);
    setVan(null);
    setTravel(null);
    setNews([]);
    clearEffects();
    hush();
    setCelebrate(false);
    setView(state);
    setDice(state?.turn.lastRoll ?? [1, 1]);
    setTumble(null);
    setBusy(false);
    logId.current = Math.max(0, ...fresh.map((entry) => entry.id));
    setLog(fresh);
  }, [clearEffects, setDice]);

  const isBusy = useCallback(() => running.current, []);
  const dismissNews = useCallback(() => setNews([]), []);
  const endCelebration = useCallback(() => setCelebrate(false), []);

  return {
    view,
    dice,
    rolling: tumble !== null,
    tumble,
    busy,
    log,
    card,
    van,
    travel,
    effects,
    news,
    celebrate,
    dismissNews,
    endCelebration,
    enqueue,
    catchUp,
    reset,
    isBusy,
  };
}
