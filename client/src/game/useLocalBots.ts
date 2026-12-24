/**
 * Plays the bots of a local game (docs/BOTS.md, sections 5, 6 and 12.5).
 *
 * A bot is a player, not a rule: each time the game is still (nothing playing
 * on the screen) this asks the brain what a bot would do now, waits as long
 * as a person would (`botDelay`), and sends the move through `act` like a
 * button press. A new state, or events starting to play, cancels the wait and
 * asks again, so a bot never acts on a game that has moved on.
 *
 * Who moves: a bot that has an offer to answer; in an auction, any bot that
 * wants to bid (the first of their delays to run out); otherwise the bot whose
 * turn it is.
 */
import { useEffect, useRef } from "react";
import {
  botDelay,
  explainBotMove,
  type BotMemory,
  type BotPersonality,
  type DelayKind,
  type GameAction,
  type GameState,
  type PlayerId,
} from "@game/shared";

export type BotSeats = Readonly<Record<PlayerId, BotPersonality>>;

/** How long a person would think over this move: its kind sets the range. */
export function delayKind(state: GameState, action: GameAction, answering: boolean): DelayKind {
  if (answering) return "answerOffer";
  if (action.type === "offerTrade") return "makeOffer";
  if (action.type === "bid") return "bid";
  // The very first move of the game.
  if (state.turn.number === 1 && state.turn.stage.type === "awaitingRoll" && action.type === "roll") return "first";
  switch (action.type) {
    case "roll":
    case "endTurn":
    case "payJailFine":
    case "useJailCard":
    case "closeAuction":
      return "simple";
    default:
      return "choice";
  }
}

/** The bot that moves next, and the move and the wait before it; null when no bot has a move now. */
export function nextBotMove(
  state: GameState,
  bots: BotSeats,
  memories: ReadonlyMap<PlayerId, BotMemory>,
  random: () => number,
): { playerId: PlayerId; action: GameAction; delayMs: number } | null {
  if (state.status !== "playing") return null;
  const asking = (playerId: PlayerId) => {
    const personality = bots[playerId];
    const player = state.players.find((p) => p.id === playerId);
    if (!personality || !player || player.bankrupt) return null;
    const choice = explainBotMove(state, playerId, personality, random, memories.get(playerId));
    return choice.action ? { playerId, action: choice.action, personality } : null;
  };

  // Offers made to bots are answered first (a person answers them whoever's turn it is).
  for (const offer of state.offers) {
    const move = asking(offer.to);
    if (move && (move.action.type === "acceptTrade" || move.action.type === "declineTrade")) {
      return { playerId: move.playerId, action: move.action, delayMs: botDelay("answerOffer", move.personality, random) };
    }
  }

  // A vote to kick the player who isn't playing (online): every bot agrees once a person has voted, after a short pause.
  if (state.kick) {
    for (const player of state.players) {
      const move = asking(player.id);
      if (move?.action.type === "voteKick") return { playerId: move.playerId, action: move.action, delayMs: botDelay("simple", move.personality, random) };
    }
  }

  const stage = state.turn.stage;
  const candidates = stage.type === "auction" ? state.players.filter((p) => bots[p.id]) : state.players.filter((p, i) => bots[p.id] && i === state.currentPlayerIndex);
  let best: { playerId: PlayerId; action: GameAction; delayMs: number } | null = null;
  for (const player of candidates) {
    const move = asking(player.id);
    if (!move) continue;
    const delayMs = botDelay(delayKind(state, move.action, false), move.personality, random);
    // In an auction, whoever is quickest bids.
    if (!best || delayMs < best.delayMs) best = { playerId: move.playerId, action: move.action, delayMs };
  }
  return best;
}

/**
 * Runs the bots of `bots` in the game `state`: while `busy` (events playing) or the game is over, none
 * moves. `act` sends a move as a player.
 */
export function useLocalBots(
  state: GameState | null,
  busy: boolean,
  bots: BotSeats,
  memories: ReadonlyMap<PlayerId, BotMemory>,
  act: (action: GameAction, playerId: PlayerId) => Promise<void>,
  /** Online: tells the room which offer a bot has open while it "reads" it (null: none), as a person's screen does. */
  reading?: (playerId: PlayerId, offerId: number | null) => void,
): void {
  const actRef = useRef(act);
  actRef.current = act;
  const readingRef = useRef(reading);
  readingRef.current = reading;
  const hasBots = Object.keys(bots).length > 0;
  useEffect(() => {
    if (!state || !hasBots || busy || state.status !== "playing") return;
    const move = nextBotMove(state, bots, memories, Math.random);
    if (!move) return;
    const { action, playerId } = move;
    const offerId = action.type === "acceptTrade" || action.type === "declineTrade" ? action.offerId : null;
    if (offerId !== null) readingRef.current?.(playerId, offerId);
    const timer = setTimeout(() => void actRef.current(action, playerId), move.delayMs);
    return () => {
      clearTimeout(timer);
      if (offerId !== null) readingRef.current?.(playerId, null);
    };
    // `bots` and `memories` don't change during a game; a new state or a finished playback asks again.
  }, [state, busy, hasBots]); // eslint-disable-line react-hooks/exhaustive-deps
}
