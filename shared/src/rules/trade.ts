/**
 * Trading: one player offers another a swap of tiles, cash and jail cards.
 *
 * An offer is a stage of its own (`trade`), so while it is open nothing else
 * can happen and nothing in it can go stale. The player it is made to accepts,
 * declines or counters; the player who made it may cancel.
 */
import type { GameEvent } from "../actions.js";
import { BOARD, groupTiles, isOwnable } from "../board.js";
import { clonePlain } from "../clone.js";
import type { GameState, Player, PlayerId, TradeOffer, TradeSide } from "../types.js";
import { transfer } from "./money.js";

export interface PendingTrade {
  offer: TradeOffer;
  /** What the turn goes back to waiting for once the offer is dealt with. */
  resume: "awaitingRoll" | "awaitingEndTurn";
}

/** The open offer, if the game is waiting on one. */
export function pendingTrade(state: GameState): PendingTrade | null {
  const { stage } = state.turn;
  return stage.type === "trade" ? { offer: stage.offer, resume: stage.resume } : null;
}

/** A side with nothing in it. */
export const emptySide = (): TradeSide => ({ cash: 0, tiles: [], jailCards: 0 });

const isEmpty = (side: TradeSide) => side.cash === 0 && side.tiles.length === 0 && side.jailCards === 0;

/** Why `giver` can't hand over everything in `side`, or null if they can. */
function checkSide(state: GameState, giver: Player, side: TradeSide): string | null {
  if (side.cash < 0 || side.jailCards < 0) return "A trade can't contain a negative amount";
  if (side.cash > giver.cash) return `${giver.name} has $${giver.cash} and can't give $${side.cash}`;
  if (side.jailCards > giver.jailCards.length) {
    return `${giver.name} has ${giver.jailCards.length} jail card${giver.jailCards.length === 1 ? "" : "s"} and can't give ${side.jailCards}`;
  }
  if (new Set(side.tiles).size !== side.tiles.length) return "A tile is in the trade twice";
  for (const index of side.tiles) {
    const tile = BOARD[index];
    if (!tile || !isOwnable(tile)) return `${tile?.name ?? "That tile"} can't be traded: only properties, stations and utilities can`;
    if (state.properties[index]?.owner !== giver.id) return `${giver.name} doesn't own ${tile.name}`;
    // A colour set with houses or a hotel stays together: sell the buildings first.
    if (tile.type === "property" && groupTiles(tile.group).some((i) => (state.properties[i]?.buildings ?? 0) > 0)) {
      return `${tile.name} can't be traded: sell the buildings on the ${tile.group} set first`;
    }
  }
  return null;
}

/**
 * Why `fromId` can't offer `give` for `get` to `toId` now, or null if they can.
 * Checks the people and what each side holds; the turn's stage is checked elsewhere.
 */
export function checkOffer(state: GameState, fromId: PlayerId, toId: PlayerId, give: TradeSide, get: TradeSide): string | null {
  const from = state.players.find((p) => p.id === fromId);
  const to = state.players.find((p) => p.id === toId);
  if (!from || from.bankrupt) return "You are not in the game";
  if (!to || to.bankrupt) return "That player is not in the game";
  if (from.id === to.id) return "You can't trade with yourself";
  if (isEmpty(give) && isEmpty(get)) return "Offer or ask for something";
  return checkSide(state, from, give) ?? checkSide(state, to, get);
}

/**
 * An offer that `checkOffer` would accept between these two players if any
 * offer would (a $1 payment, or a tile, or a jail card, each way), or an empty
 * one. Used to say whether making an offer is possible at all.
 */
export function probeOffer(state: GameState, fromId: PlayerId, toId: PlayerId): { give: TradeSide; get: TradeSide } {
  const candidates: { give: TradeSide; get: TradeSide }[] = [];
  const first = (playerId: PlayerId): TradeSide[] => {
    const tile = BOARD.find((t) => isOwnable(t) && state.properties[t.index]?.owner === playerId);
    return [
      { cash: 1, tiles: [], jailCards: 0 },
      { cash: 0, tiles: tile ? [tile.index] : [], jailCards: 0 },
      { cash: 0, tiles: [], jailCards: 1 },
    ];
  };
  for (const give of first(fromId)) candidates.push({ give, get: emptySide() });
  for (const get of first(toId)) candidates.push({ give: emptySide(), get });
  return candidates.find((c) => checkOffer(state, fromId, toId, c.give, c.get) === null) ?? candidates[0]!;
}

/** The other players still in the game, in turn order starting after `playerId`. */
export function tradePartners(state: GameState, playerId: PlayerId): Player[] {
  const from = state.players.findIndex((p) => p.id === playerId);
  const ordered = [...state.players.slice(from + 1), ...state.players.slice(0, Math.max(from, 0))];
  return ordered.filter((p) => p.id !== playerId && !p.bankrupt);
}

/** Make the offer: the game now waits for the answer. Changes `draft` in place. */
export function offerTrade(draft: GameState, player: Player, to: PlayerId, give: TradeSide, get: TradeSide): GameEvent[] {
  const resume = draft.turn.stage.type === "awaitingRoll" ? "awaitingRoll" : "awaitingEndTurn";
  const offer: TradeOffer = { from: player.id, to, give: clonePlain(give), get: clonePlain(get) };
  draft.turn.stage = { type: "trade", offer, resume };
  return [{ type: "tradeOffered", from: player.id, to, give: clonePlain(give), get: clonePlain(get) }];
}

/** Why `player` can't answer the open offer (accept, decline or counter), or null if they can. */
export function checkAnswer(state: GameState, player: Player): string | null {
  const pending = pendingTrade(state);
  if (!pending) return "There is no trade offer";
  if (player.id !== pending.offer.to) {
    const to = state.players.find((p) => p.id === pending.offer.to);
    return `Waiting for ${to?.name ?? "the other player"} to answer`;
  }
  return null;
}

/** Why `player` can't accept: they can't answer, or something in the offer no longer holds. */
export function checkAccept(state: GameState, player: Player): string | null {
  const problem = checkAnswer(state, player);
  if (problem) return problem;
  const { offer } = pendingTrade(state)!;
  return checkOffer(state, offer.from, offer.to, offer.give, offer.get);
}

/** Why `player` can't withdraw the open offer, or null if they can. */
export function checkCancel(state: GameState, player: Player): string | null {
  const pending = pendingTrade(state);
  if (!pending) return "There is no trade offer";
  if (player.id !== pending.offer.from) return "Only the player who made the offer can cancel it";
  return null;
}

/** Why `player` can't answer with this counter-offer, or null if they can. */
export function checkCounter(state: GameState, player: Player, give: TradeSide, get: TradeSide): string | null {
  const problem = checkAnswer(state, player);
  if (problem) return problem;
  const { offer } = pendingTrade(state)!;
  return checkOffer(state, player.id, offer.from, give, get);
}

/** Hand `side` from `giver` to `receiver`: tiles, jail cards (the first ones held). Changes `draft` in place. */
function handOver(draft: GameState, giver: Player, receiver: Player, side: TradeSide): void {
  for (const index of side.tiles) draft.properties[index]!.owner = receiver.id;
  receiver.jailCards.push(...giver.jailCards.splice(0, side.jailCards));
}

/** Accept the open offer: everything changes hands at once. Call only after `checkAccept` passes. */
export function acceptTrade(draft: GameState): GameEvent[] {
  const { offer, resume } = pendingTrade(draft)!;
  const from = draft.players.find((p) => p.id === offer.from)!;
  const to = draft.players.find((p) => p.id === offer.to)!;
  const events: GameEvent[] = [
    { type: "tradeAccepted", from: from.id, to: to.id, give: clonePlain(offer.give), get: clonePlain(offer.get) },
  ];
  events.push(...transfer(draft, from.id, to.id, offer.give.cash, "trade"));
  events.push(...transfer(draft, to.id, from.id, offer.get.cash, "trade"));
  handOver(draft, from, to, offer.give);
  handOver(draft, to, from, offer.get);
  draft.turn.stage = { type: resume };
  return events;
}

/** Turn the open offer down. Changes `draft` in place. */
export function declineTrade(draft: GameState): GameEvent[] {
  const { offer, resume } = pendingTrade(draft)!;
  draft.turn.stage = { type: resume };
  return [{ type: "tradeDeclined", from: offer.from, to: offer.to }];
}

/** Withdraw the open offer. Changes `draft` in place. */
export function cancelTrade(draft: GameState): GameEvent[] {
  const { offer, resume } = pendingTrade(draft)!;
  draft.turn.stage = { type: resume };
  return [{ type: "tradeCancelled", from: offer.from, to: offer.to }];
}

/** Answer with a new offer the other way round: the answering player now offers, and the first one answers. */
export function counterTrade(draft: GameState, player: Player, give: TradeSide, get: TradeSide): GameEvent[] {
  const { offer, resume } = pendingTrade(draft)!;
  const counter: TradeOffer = { from: player.id, to: offer.from, give: clonePlain(give), get: clonePlain(get) };
  draft.turn.stage = { type: "trade", offer: counter, resume };
  return [{ type: "tradeCountered", from: player.id, to: offer.from, give: clonePlain(give), get: clonePlain(get) }];
}
