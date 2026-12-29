/**
 * Plays one move's events on a stage (the screen): the dice, the piece's way
 * to its tile, the police van, the cards, and then each event's change.
 *
 * Every browser in a room must open and close a card at the same time, so how
 * long each part takes depends only on the move and the theme, which are the
 * same in all of them: never on this browser's own random numbers, its player
 * or its settings. With reduced motion everything takes as long, without
 * moving. Nothing here can be skipped by a player.
 */
import { BOARD, nextRandom, seedRng, type CardDeck, type DiceRoll, type GameEvent, type GameState, type PlayerId, type RngState } from "@game/shared";
import { tokenNameFor } from "../board/PlayerToken.js";
import { legMs, planWalk, type Step, type Travel } from "../board/travel.js";
import { playTrip } from "../dog/trip.js";
import { footstepsOf, type Motions } from "../themes/look.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { THROWS, randomTumble, tumbleMs, type Tumble } from "./diceTumble.js";
import { applyEventToView, hopPath, withPosition } from "./eventQueue.js";
import { FETCH_PACE, vanTrip, type VanOut, type VanStep } from "./policeVan.js";
import type { VanSound } from "./sound.js";
import type { SoundName } from "./sounds.js";
import type { Timeline } from "./timeline.js";

const STEP_MS = 160;
/** Long moves (cards sending you across the board) hop faster, to take at most this long. */
const MAX_MOVE_MS = 2400;
/** A message (a drawn card, a flat tax) stays up this long, for everyone; then its effect plays. */
export const CARD_MS = 5000;

/** The message on screen while playback waits for it to be read. */
export type Message =
  | { kind: "drawn"; playerId: PlayerId; deck: CardDeck; cardId: number }
  /** A tax with nothing to choose. */
  | { kind: "tax"; playerId: PlayerId; tileIndex: number };

/** One move to play: the state before it, its events, and the state after. */
export interface PlayedMove {
  before: GameState;
  events: readonly GameEvent[];
  after: GameState;
}

/** Where a move is played. */
export interface Stage {
  /** What the dice show now. */
  shownDice: () => DiceRoll;
  dice: (roll: DiceRoll) => void;
  /** How the dice are rolling; null once they lie still. */
  tumble: (tumble: Tumble | null) => void;
  view: (state: GameState) => void;
  travel: (travel: Travel | null) => void;
  van: (van: VanOut | null) => void;
  message: (message: Message | null) => void;
  /** An event happens now, in the game as `shown`: its line in the log, its effect and its sound. */
  event: (event: GameEvent, shown: GameState) => void;
  sound: (name: SoundName, afterMs?: number) => void;
  /** The dice knock as they roll, or once as they show the number (reduced motion). */
  diceSound: (tumble: Tumble | null) => void;
  /** Starts the sound of who fetches a player on this screen: the police van's siren and engine, or the jailer's steps. Returns what changes and stops it. */
  vanSound: (trip: readonly VanStep[]) => VanSound;
  /** Playback was stopped (another game, the page closed): nothing more is shown. */
  stopped: () => boolean;
  reducedMotion: boolean;
}

/** Random numbers for how a move looks, the same in every browser: from the game's own random state after it. */
export function showRandom(after: GameState): () => number {
  // Seeded apart from the game's own numbers, so that the movement never hints at the next roll.
  const holder: { rng: RngState } = { rng: seedRng(`show ${after.rng.join()}`) };
  return () => nextRandom(holder);
}

/** How a player's piece walks in this game's theme; undefined if it hops instead. */
function legsOf(view: GameState, playerId: string): Motions | undefined {
  const player = view.players.find((p) => p.id === playerId);
  return player && LOOKS[view.settings.themeId]?.motions(tokenNameFor(player.color));
}

/** The message an event shows as it happens, and which the game waits for. */
function messageOf(event: GameEvent, shown: GameState): Message | null {
  if (event.type === "drewCard") return { kind: "drawn", playerId: event.playerId, deck: event.deck, cardId: event.cardId };
  // Landing on a flat tax, also with nothing to pay it with; not paying off what was owed for one.
  const owes = event.type === "debtOwed" || (event.type === "payment" && !event.debt);
  if (!owes || event.reason !== "tax" || event.tileIndex === undefined) return null;
  const tile = BOARD[event.tileIndex];
  if (tile?.type !== "tax" || tile.percent !== undefined) return null;
  return { kind: "tax", playerId: event.from, tileIndex: event.tileIndex };
}

/** Plays the move. Returns the view after its events, or null if it was stopped. */
export async function playMove({ before, events, after }: PlayedMove, stage: Stage, time: Timeline): Promise<GameState | null> {
  const { stopped, reducedMotion } = stage;
  const random = showRandom(after);
  let shown = before;
  let taxShown = false;

  for (const event of events) {
    if (event.type === "diceRolled") {
      // Each die starts on the number it shows and ends on the rolled one, thrown the theme's way.
      const roll = randomTumble(stage.shownDice(), event.dice, THROWS[shown.settings.themeId], random);
      if (!reducedMotion) {
        stage.dice(event.dice);
        stage.diceSound(roll);
      }
      stage.tumble(roll);
      await time.wait(tumbleMs(roll));
      if (stopped()) return null;
      if (reducedMotion) {
        // They lay still on the old number until the others' dice have stopped too.
        stage.dice(event.dice);
        stage.diceSound(null);
      }
      stage.tumble(null);
    }

    if (event.type === "moved") {
      const { playerId, from, steps } = event;
      const motions = legsOf(shown, playerId);
      if (motions) {
        const legs = planWalk(motions, from, steps);
        if (reducedMotion) {
          await time.wait(legs.reduce((sum, leg) => sum + leg.ms, 0));
          if (stopped()) return null;
        } else {
          const footsteps = footstepsOf(motions);
          let stepped = 0;
          const footstep = () => footsteps.each[stepped++ % footsteps.each.length]!;
          if (footsteps.start) stage.sound(footsteps.start);
          let at = from;
          const show = (leg: Step) => {
            // A footstep a tile; rounding a corner takes it over two (a corner taken in stride is
            // three strides to the same tile, along one curve: the steps come with the first).
            if (leg.position !== at) {
              stage.sound(footstep());
              if (leg.corner) stage.sound(footstep(), legMs(leg) / 2);
            }
            at = leg.position;
            shown = withPosition(shown, playerId, leg.position);
            stage.travel({ ...leg, playerId });
            stage.view(shown);
          };
          if (!(await playTrip(legs, show, stopped, (ms) => time.wait(ms)))) return null;
          // There: it sits down or turns to face us by itself, while the game goes on.
          stage.travel(null);
        }
      } else {
        const path = hopPath(from, steps);
        const stepMs = Math.min(STEP_MS, MAX_MOVE_MS / Math.max(path.length, 1));
        for (const position of path) {
          await time.wait(stepMs);
          if (stopped()) return null;
          if (reducedMotion) continue;
          shown = withPosition(shown, playerId, position);
          stage.view(shown);
          stage.sound("step");
        }
      }
    }

    // Sent to jail from the Go to Jail tile or by a card: the police van fetches the player first.
    if (event.type === "wentToJail" && (event.reason === "goToJailTile" || event.reason === "card")) {
      const pickup = shown.players.find((p) => p.id === event.playerId)?.position;
      if (pickup !== undefined && !(await fetchWithVan(vanTrip(pickup, event.playerId, FETCH_PACE[shown.settings.themeId]), stage, time))) return null;
    }

    const message = messageOf(event, shown);
    const hold = async (): Promise<boolean> => {
      stage.message(message);
      await time.wait(CARD_MS);
      if (stopped()) return false;
      stage.message(null);
      return true;
    };
    // A tax is read, then paid. What can't be paid in full comes as two events: one message.
    if (message?.kind === "tax" && !taxShown) {
      taxShown = true;
      if (!(await hold())) return null;
    }

    stage.event(event, shown);
    shown = applyEventToView(shown, event);
    stage.van(null);
    stage.view(shown);

    // Show the card and hold its effects (the events after it) until it's read.
    if (message?.kind === "drawn" && !(await hold())) return null;
  }
  return shown;
}

/**
 * The police van's trip (planned in policeVan.ts): from the Jail to the player, load
 * them, and back, with its siren and engine on: the engine idles while it waits. With
 * reduced motion it only stands by the player, facing you, for as long. Returns
 * false if playback was stopped on the way. The jailer makes the same trip, on the
 * screens that draw his theme.
 */
async function fetchWithVan(trip: readonly VanStep[], stage: Stage, time: Timeline): Promise<boolean> {
  const sound = stage.vanSound(trip);
  let at = 0;
  const show = ({ position, picture, carrying }: VanStep) => stage.van({ position, picture, carrying, trip, at });
  try {
    if (stage.reducedMotion) {
      const loading = trip.findIndex((step) => step.carrying !== null);
      at = trip.slice(0, loading).reduce((sum, step) => sum + step.ms, 0);
      if (loading >= 0) show(trip[loading]!);
      sound.drive(false);
      await time.wait(trip.reduce((sum, step) => sum + step.ms, 0));
      return !stage.stopped();
    }
    for (const step of trip) {
      sound.drive(step.moving);
      show(step);
      at += step.ms;
      await time.wait(step.ms);
      if (stage.stopped()) return false;
    }
    return true;
  } finally {
    sound.stop();
    if (stage.stopped()) stage.van(null);
  }
}
