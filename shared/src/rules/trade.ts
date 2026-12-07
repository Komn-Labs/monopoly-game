/**
 * Trading: one player offers another a swap of tiles, cash and jail cards.
 *
 * An offer waits in `state.offers` while the game carries on; several can wait
 * at once. The player it is made to accepts, declines or counters; the player
 * who made it may cancel. After every action, an offer that could no longer be
 * made is cancelled, so a waiting offer is always one that can be accepted.
 */
import type { GameEvent } from "../actions.js";
import { BOARD, groupTiles, isOwnable } from "../board.js";
import { clonePlain } from "../clone.js";
import type { GameState, Player, PlayerId, TradeOffer, TradeSide } from "../types.js";
import { transfer } from "./money.js";

/** The waiting offer with this id, or undefined once it is gone. */
export function findOffer(state: GameState, offerId: number): TradeOffer | undefined {
  return state.offers.find((offer) => offer.id === offerId);
}

/** A side with nothing in it. */
export const emptySide = (): TradeSide => ({ cash: 0, tiles: [], jailCards: 0 });

const isEmpty = (side: TradeSide) => side.cash === 0 && side.tiles.length === 0 && side.jailCards === 0;

/** Why `giver` can't hand over everything in `side`, or null if they can. */
function checkSide(state: GameState, giver: Player, side: TradeSide): string | null {
  if (side.cash < 0 || side.jailCards < 0) return "A trade can't contain a negative amount";
  if (side.cash > 0 && side.cash > giver.cash) return `${giver.name} has $${giver.cash} and can't give $${side.cash}`;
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
 * Why `fromId` can't offer `give` for `get` to `toId`, or null if they can.
 * Checks the people and what each side holds; whose turn it is and the turn's
 * stage are checked elsewhere.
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

/** Put a new offer on the waiting list. Ids count up, so one is never used twice. Changes `draft` in place. */
function addOffer(draft: GameState, from: PlayerId, to: PlayerId, give: TradeSide, get: TradeSide): TradeOffer {
  const offer: TradeOffer = { id: draft.nextOfferId, from, to, give: clonePlain(give), get: clonePlain(get) };
  draft.nextOfferId += 1;
  draft.offers.push(offer);
  return offer;
}

/** Take an offer off the waiting list. Changes `draft` in place. */
function removeOffer(draft: GameState, offerId: number): TradeOffer {
  const offer = findOffer(draft, offerId)!;
  draft.offers = draft.offers.filter((o) => o !== offer);
  return offer;
}

/** Send an offer: it waits for its answer while the game goes on. Changes `draft` in place. */
export function offerTrade(draft: GameState, player: Player, to: PlayerId, give: TradeSide, get: TradeSide): GameEvent[] {
  const offer = addOffer(draft, player.id, to, give, get);
  return [{ type: "tradeOffered", offerId: offer.id, from: player.id, to, give: clonePlain(give), get: clonePlain(get) }];
}

const GONE = "That offer is no longer waiting";

/** Why `player` can't answer this offer (accept, decline or counter), or null if they can. */
export function checkAnswer(state: GameState, player: Player, offerId: number): string | null {
  const offer = findOffer(state, offerId);
  if (!offer) return GONE;
  if (player.id !== offer.to) {
    const to = state.players.find((p) => p.id === offer.to);
    return `Waiting for ${to?.name ?? "the other player"} to answer`;
  }
  return null;
}

/** Why `player` can't accept: they can't answer, or something in the offer no longer holds. */
export function checkAccept(state: GameState, player: Player, offerId: number): string | null {
  const problem = checkAnswer(state, player, offerId);
  if (problem) return problem;
  const offer = findOffer(state, offerId)!;
  return checkOffer(state, offer.from, offer.to, offer.give, offer.get);
}

/** Why `player` can't withdraw this offer, or null if they can. */
export function checkCancel(state: GameState, player: Player, offerId: number): string | null {
  const offer = findOffer(state, offerId);
  if (!offer) return GONE;
  if (player.id !== offer.from) return "Only the player who made the offer can cancel it";
  return null;
}

/** Why `player` can't answer this offer with a counter-offer, or null if they can. */
export function checkCounter(state: GameState, player: Player, offerId: number, give: TradeSide, get: TradeSide): string | null {
  const problem = checkAnswer(state, player, offerId);
  if (problem) return problem;
  return checkOffer(state, player.id, findOffer(state, offerId)!.from, give, get);
}

/** Hand `side` from `giver` to `receiver`: tiles, jail cards (the first ones held). Changes `draft` in place. */
function handOver(draft: GameState, giver: Player, receiver: Player, side: TradeSide): void {
  for (const index of side.tiles) draft.properties[index]!.owner = receiver.id;
  receiver.jailCards.push(...giver.jailCards.splice(0, side.jailCards));
}

/** Accept an offer: everything changes hands at once. Call only after `checkAccept` passes. */
export function acceptTrade(draft: GameState, offerId: number): GameEvent[] {
  const offer = removeOffer(draft, offerId);
  const from = draft.players.find((p) => p.id === offer.from)!;
  const to = draft.players.find((p) => p.id === offer.to)!;
  const events: GameEvent[] = [
    { type: "tradeAccepted", offerId, from: from.id, to: to.id, give: clonePlain(offer.give), get: clonePlain(offer.get) },
  ];
  events.push(...transfer(draft, from.id, to.id, offer.give.cash, "trade"));
  events.push(...transfer(draft, to.id, from.id, offer.get.cash, "trade"));
  handOver(draft, from, to, offer.give);
  handOver(draft, to, from, offer.get);
  return events;
}

/** Turn an offer down. Changes `draft` in place. */
export function declineTrade(draft: GameState, offerId: number): GameEvent[] {
  const offer = removeOffer(draft, offerId);
  return [{ type: "tradeDeclined", offerId, from: offer.from, to: offer.to }];
}

/** Withdraw an offer. Changes `draft` in place. */
export function cancelTrade(draft: GameState, offerId: number): GameEvent[] {
  const offer = removeOffer(draft, offerId);
  return [{ type: "tradeCancelled", offerId, from: offer.from, to: offer.to }];
}

/**
 * Answer with a new offer the other way round: the answering player now offers,
 * and the first one answers. The new offer has its own id, so an answer meant
 * for the old one can't land on it. Changes `draft` in place.
 */
export function counterTrade(draft: GameState, offerId: number, give: TradeSide, get: TradeSide): GameEvent[] {
  const old = removeOffer(draft, offerId);
  const offer = addOffer(draft, old.to, old.from, give, get);
  return [
    {
      type: "tradeCountered",
      offerId: offer.id,
      replaces: old.id,
      from: offer.from,
      to: offer.to,
      give: clonePlain(give),
      get: clonePlain(get),
    },
  ];
}

/**
 * Cancel every waiting offer that could no longer be made, with the reason in
 * the event. `applyAction` runs this after every action. Changes `draft` in place.
 */
export function cancelImpossibleOffers(draft: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  draft.offers = draft.offers.filter((offer) => {
    const reason = checkOffer(draft, offer.from, offer.to, offer.give, offer.get);
    if (reason === null) return true;
    events.push({ type: "tradeCancelled", offerId: offer.id, from: offer.from, to: offer.to, reason });
    return false;
  });
  return events;
}
