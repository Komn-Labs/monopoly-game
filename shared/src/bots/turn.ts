/**
 * Which bot moves next in a game, and how long a person would take over the
 * move (docs/BOTS.md, sections 5 and 6): the pure part of running bots, used by
 * the screen (`useLocalBots`, `useOnlineBots`) and by the checks and tests that
 * play whole games with bots.
 */
import { botDelay, type DelayKind } from "./timing.js";
import { explainBotMove } from "./brain.js";
import type { GameAction } from "../actions.js";
import type { BotPersonality } from "./personality.js";
import type { BotMemory } from "./trading.js";
import type { GameState, PlayerId } from "../types.js";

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
