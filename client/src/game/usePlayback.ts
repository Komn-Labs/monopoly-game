/**
 * Plays the engine's events on a separate "view" of the game: dice rolls,
 * tile-by-tile moves, the police van, cards that wait to be read, cash
 * changes, the short effects of `effects.ts` and the sounds of `sounds.ts`. The engine's state stays the truth; when a move's events are
 * played, the view becomes that state. Moves are played one after another, in
 * the order they are given, so an online game can hand them over as they
 * arrive. Used by the local and the online game alike.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CardDeck, DiceRoll, GameEvent, GameState } from "@game/shared";
import { tokenNameFor } from "../board/PlayerToken.js";
import { planTrip, playTrip, type Leg, type Travel } from "../dog/trip.js";
import { newsAfter } from "../dialogs/offerInfo.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { THROWS, randomTumble, tumbleMs, type Tumble } from "./diceTumble.js";
import { EFFECT_MS, effectsOf, type Effect } from "./effects.js";
import { applyEventToView, hopPath, viewDifferences, withPosition } from "./eventQueue.js";
import { addToLog, logEntry, type LogEntry } from "./log.js";
import { startPause, type Pause } from "./pause.js";
import { vanRoute, type VanState } from "./policeVan.js";
import { hush, playDice, playDiceDown, playSound, startSiren } from "./sound.js";
import { soundOf } from "./sounds.js";
import type { Viewer } from "./viewer.js";

const STEP_MS = 160;
/** Long moves (cards sending you across the board) hop faster, to take at most this long. */
const MAX_MOVE_MS = 2400;
/** The police van drives a tile this fast, and waits this long to load the player. */
const VAN_STEP_MS = 85;
const VAN_PICKUP_MS = 600;
/** A drawn card stays up this long unless the player clicks OK first. */
export const CARD_MS = 6000;
/** An auction ends this long after the last bid (or its start): the same time the server uses online. */
export { AUCTION_MS } from "@game/shared";

/** The card on screen while playback waits for it to be read. */
export interface DrawnCard {
  playerId: string;
  deck: CardDeck;
  cardId: number;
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

/** Whether a player's piece stands up and walks in this game's theme, instead of hopping. */
function hasLegs(view: GameState, playerId: string): boolean {
  const player = view.players.find((p) => p.id === playerId);
  return !!player && !!LOOKS[view.settings.themeId]?.motions(tokenNameFor(player.color));
}

/** One move to play: the state before it, its events, and the state after. */
interface QueuedMove {
  before: GameState;
  events: GameEvent[];
  after: GameState;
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
  /** A card just drawn: playback waits until it is dismissed (or times out). */
  card: DrawnCard | null;
  /** The police van, while it fetches a player from the Go to Jail tile. */
  van: VanState | null;
  /** A piece with legs on its way to its tile. */
  travel: Travel | null;
  /** Money in flight and tiles just bought, built on and so on; each goes by itself. */
  effects: Effect[];
  /** How trade offers just ended, as sentences; cleared by a new offer or when the turn passes. */
  news: string[];
  /** The game has just been won here: celebrate (not after a refresh). */
  celebrate: boolean;
  dismissCard: () => void;
  dismissNews: () => void;
  endCelebration: () => void;
  /** Play a move's events after the ones already playing. */
  enqueue: (before: GameState, events: GameEvent[], after: GameState) => void;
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
  const [card, setCard] = useState<DrawnCard | null>(null);
  const [van, setVan] = useState<VanState | null>(null);
  const [travel, setTravel] = useState<Travel | null>(null);
  const [news, setNews] = useState<string[]>([]);
  const [effects, setEffects] = useState<Effect[]>([]);
  const [celebrate, setCelebrate] = useState(false);

  // `playback` changes whenever playback must stop (a reset, the page closed); a running loop then exits.
  const playback = useRef(0);
  const queue = useRef<QueuedMove[]>([]);
  const running = useRef(false);
  const logId = useRef(Math.max(0, ...log.map((entry) => entry.id)));
  const cardPause = useRef<Pause | null>(null);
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
      cardPause.current?.dismiss();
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

  /** Animate `events` from `before` to `after`. Returns false if playback was stopped. */
  const play = useCallback(
    async ({ before, events, after }: QueuedMove, stopped: () => boolean): Promise<boolean> => {
      const reduceMotion = prefersReducedMotion();
      let shown = before;

      for (const event of events) {
        if (event.type === "diceRolled" && !reduceMotion) {
          // Each die starts on the number it shows and ends on the rolled one, thrown the theme's way.
          const roll = randomTumble(shownDice.current, event.dice, THROWS[shown.settings.themeId]);
          setDice(event.dice);
          setTumble(roll);
          playDice(roll);
          await wait(tumbleMs(roll));
          if (stopped()) return false;
          setTumble(null);
        }
        if (event.type === "diceRolled") setDice(event.dice);
        if (event.type === "diceRolled" && reduceMotion) playDiceDown();

        if (event.type === "moved" && !reduceMotion && hasLegs(shown, event.playerId)) {
          const { playerId } = event;
          const show = (leg: Leg) => {
            // A footstep a tile; rounding a corner takes it over two.
            if (leg.position !== event.from) playSound("step");
            if (leg.corner) playSound("step", leg.ms / 2);
            shown = withPosition(shown, playerId, leg.position);
            setTravel({ ...leg, playerId });
            setView(shown);
          };
          if (!(await playTrip(planTrip(event.from, event.steps), show, stopped))) return false;
          // There: it sits down by itself, while the game goes on.
          setTravel(null);
        } else if (event.type === "moved" && !reduceMotion) {
          const path = hopPath(event.from, event.steps);
          const stepMs = Math.min(STEP_MS, MAX_MOVE_MS / Math.max(path.length, 1));
          for (const position of path) {
            await wait(stepMs);
            if (stopped()) return false;
            shown = withPosition(shown, event.playerId, position);
            setView(shown);
            playSound("step");
          }
        }

        // Sent to jail from the Go to Jail tile: the police van fetches the player first.
        if (event.type === "wentToJail" && event.reason === "goToJailTile" && !reduceMotion) {
          const pickup = shown.players.find((p) => p.id === event.playerId)?.position;
          if (pickup !== undefined && !(await fetchWithVan(pickup, event.playerId, setVan, stopped))) return false;
        }

        addLog(event, shown);
        showEffects(event, shown);
        const sound = soundOf(event, viewer.current);
        if (sound) playSound(sound);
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
      if (!(await play(move, stopped))) return; // stopped by a reset, which cleared the queue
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
      queue.current.push({ before, events, after });
      void run();
    },
    [run],
  );

  const reset = useCallback((state: GameState | null, fresh: LogEntry[]) => {
    playback.current++; // stop any playback in progress
    queue.current = [];
    running.current = false;
    cardPause.current?.dismiss();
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
  const dismissCard = useCallback(() => cardPause.current?.dismiss(), []);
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
    dismissCard,
    dismissNews,
    endCelebration,
    enqueue,
    reset,
    isBusy,
  };
}
