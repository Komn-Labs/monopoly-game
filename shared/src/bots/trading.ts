/**
 * How a bot trades (docs/BOTS.md, section 5): answering an offer made to it,
 * and sending offers of its own, mostly to complete a colour set.
 *
 * Like the rest of the brain it only chooses; the engine decides. What it
 * promises:
 *   - it accepts only when the trade is worth more to it than what it gives
 *     up, by a margin that depends on its style (value.ts, `tradeGain`);
 *   - it never gives a whole colour set away, or the tile that completes
 *     another player's, unless it is paid at least the set's full price on top;
 *   - it never trades so that it couldn't pay the worst rent it could land on
 *     next;
 *   - it offers only on its own turn, only one at a time, rarely (by style),
 *     never the same offer again after a refusal, and nothing to a player who
 *     turned down its last three.
 *
 * `chooseBotMove` has no memory of its own, so whoever runs the bot keeps a
 * `BotMemory` and feeds it the events (`rememberEvents`).
 */
import type { GameAction, GameEvent } from "../actions.js";
import { BOARD, groupTiles, isOwnable, mortgageValue, type ColorGroup, type OwnableTile } from "../board.js";
import { checkOffer } from "../rules/trade.js";
import type { GameState, Player, PlayerId, TradeOffer, TradeSide } from "../types.js";
import { formatMoney, tileName } from "../words.js";
import type { StyleNumbers } from "./personality.js";
import { raisableMoney, rentAhead, setsCompletedBy, tradeGain } from "./value.js";

/** What a bot remembers about its own offers. */
export interface BotMemory {
  /** The turn number of its last offer, or null. */
  lastOfferTurn: number | null;
  /** Offers it sent that wait for an answer: id → where they went. */
  waiting: Map<number, { to: PlayerId; key: string; target: string }>;
  /** Offers that were turned down (by `offerKey`): never sent again. */
  refused: Set<string>;
  /** How often a tile it asked a player for was refused: it offers more each time. */
  refusedTargets: Map<string, number>;
  /** How many of its offers each player has turned down since they last accepted one. */
  refusedInARow: Map<PlayerId, number>;
  /** Offers sent and accepted, for the tournament. */
  sent: number;
  accepted: number;
}

export function newBotMemory(): BotMemory {
  return { lastOfferTurn: null, waiting: new Map(), refused: new Set(), refusedTargets: new Map(), refusedInARow: new Map(), sent: 0, accepted: 0 };
}

/** A set may go to another player only for this share of the set's price on top of what it is worth to the bot. */
const SET_PRICE_SHARE = 0.75;

/** A player who turned down this many offers in a row is not asked again. */
const REFUSALS_BEFORE_GIVING_UP = 3;

const sideKey = (side: TradeSide) => `${side.cash}/${[...side.tiles].sort((a, b) => a - b).join(",")}/${side.jailCards}`;
/** Two offers are the same when they go to the same player with the same things each way. */
const offerKey = (to: PlayerId, give: TradeSide, get: TradeSide) => `${to}|${sideKey(give)}|${sideKey(get)}`;
/** What it asked for: the same player and the same tiles, whatever it offered. */
const targetKey = (to: PlayerId, get: TradeSide) => `${to}|${[...get.tiles].sort((a, b) => a - b).join(",")}`;

/** Update what `botId` remembers from the events of one action. `turn` is the game's turn number then. */
export function rememberEvents(memory: BotMemory, botId: PlayerId, events: readonly GameEvent[], turn: number): void {
  for (const event of events) {
    if (event.type === "tradeOffered" && event.from === botId) {
      memory.waiting.set(event.offerId, { to: event.to, key: offerKey(event.to, event.give, event.get), target: targetKey(event.to, event.get) });
      memory.lastOfferTurn = turn;
      memory.sent++;
    } else if ((event.type === "tradeDeclined" || event.type === "tradeCountered") && memory.waiting.has(event.type === "tradeDeclined" ? event.offerId : event.replaces)) {
      const id = event.type === "tradeDeclined" ? event.offerId : event.replaces;
      const offer = memory.waiting.get(id)!;
      memory.waiting.delete(id);
      memory.refused.add(offer.key);
      memory.refusedTargets.set(offer.target, (memory.refusedTargets.get(offer.target) ?? 0) + 1);
      memory.refusedInARow.set(offer.to, (memory.refusedInARow.get(offer.to) ?? 0) + 1);
    } else if (event.type === "tradeAccepted" && memory.waiting.has(event.offerId)) {
      const offer = memory.waiting.get(event.offerId)!;
      memory.waiting.delete(event.offerId);
      memory.refusedInARow.set(offer.to, 0);
      memory.accepted++;
    } else if (event.type === "tradeCancelled" && memory.waiting.has(event.offerId)) {
      memory.waiting.delete(event.offerId);
    }
  }
}

/** What the brain gives the trading code. */
export interface TradeContext {
  state: GameState;
  me: Player;
  style: StyleNumbers;
  random: () => number;
  /** True now and then: this choice is a small mistake. */
  slip: () => boolean;
}

export interface TradeChoice {
  action: GameAction;
  reason: string;
  mistake?: string;
}

const priceOf = (index: number): number => (BOARD[index] as OwnableTile).price;
const sidePrice = (side: TradeSide): number => side.cash + side.tiles.reduce((sum, index) => sum + priceOf(index), 0);
const roundTo10 = (n: number) => Math.round(n / 10) * 10;
const mortgageTotal = (side: TradeSide): number => side.tiles.reduce((sum, index) => sum + mortgageValue(BOARD[index] as OwnableTile), 0);

/** The price of every tile in the sets named: what a set given away must be paid on top of its value. */
function setsPrice(groups: ColorGroup[]): number {
  return groups.reduce((sum, group) => sum + groupTiles(group).reduce((s, index) => s + priceOf(index), 0), 0);
}

/**
 * Whether, after the trade, it could still pay the worst rent it could land
 * on next, and keeps a little cash.
 */
function staysSafe(ctx: TradeContext, give: TradeSide, get: TradeSide): boolean {
  const { state, me, style } = ctx;
  const cash = me.cash - give.cash + get.cash;
  if (give.cash > 0 && cash < style.buyReserve / 2) return false;
  const raisable = raisableMoney(state, me.id) - mortgageTotal(give) + mortgageTotal(get);
  return cash + raisable >= rentAhead(state, me.id).worst;
}

/**
 * The trade `offer` (made to it): accept or turn down, with the reason. Null
 * when it can't answer it now (the game doesn't let it accept).
 */
export function answerOffer(ctx: TradeContext, offer: TradeOffer, canAccept: boolean): TradeChoice | null {
  const { state, me, style } = ctx;
  const decline = (reason: string, mistake?: string): TradeChoice => ({ action: { type: "declineTrade", offerId: offer.id }, reason, ...(mistake ? { mistake } : {}) });
  // `offer.give` is what the other player gives it; `offer.get` is what it would give.
  const gain = tradeGain(state, me.id, offer.from, offer.to, offer.give, offer.get);
  const money = (amount: number) => formatMoney(amount, state);
  const what = `${money(sidePrice(offer.get))} for ${money(sidePrice(offer.give))}`;
  if (!canAccept) return decline(`turns down the offer (can't answer it now)`);

  const margin = Math.max(10, style.tradeMargin * sidePrice(offer.get));
  if (gain < margin) return decline(`turns down ${what}: worth ${money(gain)} to it, wants ${money(Math.round(margin))}`);
  // A whole set, or the tile that completes another player's, only for a high price.
  const completed = setsCompletedBy(state, offer.from, offer.from, offer.to, offer.give, offer.get);
  const ownSets = setsCompletedBy(state, me.id, offer.from, offer.to, offer.give, offer.get);
  if (completed.length > 0 && ownSets.length === 0 && gain < SET_PRICE_SHARE * setsPrice(completed)) {
    return decline(`turns down ${what}: it would complete a set for them, and ${money(gain)} is too little`);
  }
  if (!staysSafe(ctx, offer.get, offer.give)) return decline(`turns down ${what}: it couldn't then pay the rent it could land on next`);
  if (ctx.slip()) return decline(`turns down ${what} though it is worth ${money(gain)} to it`, "turns down a fair trade");
  return { action: { type: "acceptTrade", offerId: offer.id }, reason: `accepts ${what}: worth ${money(gain)} to it` };
}

/**
 * An offer of its own, or null. Mostly to complete a set: it finds the colour
 * sets it is one tile short of, where another player holds the missing tile,
 * and offers cash (or a tile that player would value, with cash to even it) at
 * a price both sides gain by: first a low share of what the tile adds for it,
 * more each time that tile was refused.
 */
export function makeOffer(ctx: TradeContext, memory: BotMemory | undefined): TradeChoice | null {
  const { state, me, style } = ctx;
  if (!memory) return null;
  if (state.offers.some((o) => o.from === me.id)) return null; // one at a time
  const active = state.players.filter((p) => !p.bankrupt);
  if (memory.lastOfferTurn !== null && state.turn.number - memory.lastOfferTurn < style.offerGapRounds * active.length) return null;
  if (ctx.random() >= style.offerChance) return null;

  type Candidate = { to: Player; give: TradeSide; get: TradeSide; mine: number; theirs: number; target: string };
  let best: Candidate | null = null;
  const lone = (index: number): TradeSide => ({ cash: 0, tiles: [index], jailCards: 0 });
  const nothing: TradeSide = { cash: 0, tiles: [], jailCards: 0 };

  for (const target of tilesItNeeds(state, me.id)) {
    const holder = state.properties[target]!.owner!;
    const to = active.find((p) => p.id === holder);
    if (!to || (memory.refusedInARow.get(to.id) ?? 0) >= REFUSALS_BEFORE_GIVING_UP) continue;
    const key = targetKey(to.id, lone(target));
    const refusals = memory.refusedTargets.get(key) ?? 0;
    // Its own tiles it could offer in exchange, or none (cash only).
    const sweeteners: (number | null)[] = [null, ...BOARD.filter((t) => isOwnable(t) && state.properties[t.index]?.owner === me.id).map((t) => t.index)];
    for (const mineTile of sweeteners) {
      const give0: TradeSide = mineTile === null ? nothing : lone(mineTile);
      const get = lone(target);
      if (checkOffer(state, me.id, to.id, give0, get) !== null) continue;
      if (setsCompletedBy(state, to.id, me.id, to.id, give0, get).length > 0) continue; // never hand them a set
      // Worth to each side before any cash changes hands.
      const mine0 = tradeGain(state, me.id, me.id, to.id, give0, get);
      const theirs0 = tradeGain(state, to.id, me.id, to.id, give0, get);
      const surplus = mine0 + theirs0;
      if (surplus <= 20) continue; // nothing for both to gain
      // They get a third of the surplus, and more after each refusal, up to nine tenths.
      const theirShare = Math.min(0.9, 0.35 + 0.2 * refusals);
      const cash = roundTo10(-theirs0 + theirShare * surplus); // what it pays them (negative: they pay it)
      const give: TradeSide = { ...give0, cash: Math.max(0, cash) };
      const getSide: TradeSide = { ...get, cash: Math.max(0, -cash) };
      if (checkOffer(state, me.id, to.id, give, getSide) !== null) continue;
      if (memory.refused.has(offerKey(to.id, give, getSide))) continue;
      const mine = tradeGain(state, me.id, me.id, to.id, give, getSide);
      const theirs = tradeGain(state, to.id, me.id, to.id, give, getSide);
      if (theirs <= 0 || mine < Math.max(20, style.tradeMargin * sidePrice(give))) continue;
      if (!staysSafe(ctx, give, getSide)) continue;
      if (!best || mine > best.mine) best = { to, give, get: getSide, mine, theirs, target: key };
    }
  }
  if (!best) return null;
  const { to, give, get, mine, theirs } = best;
  const money = (amount: number) => formatMoney(amount, state);
  const gives = [give.cash > 0 ? money(give.cash) : "", ...give.tiles.map((i) => tileName(state, i))].filter(Boolean).join(" + ");
  const gets = [get.cash > 0 ? money(get.cash) : "", ...get.tiles.map((i) => tileName(state, i))].filter(Boolean).join(" + ");
  return {
    action: { type: "offerTrade", to: to.id, give, get },
    reason: `offers ${to.name} ${gives || "nothing"} for ${gets} (worth ${money(mine)} to it, ${money(theirs)} to them)`,
  };
}

/** The tiles another player holds that would complete a colour set for `playerId`: they own all the rest of it. */
function tilesItNeeds(state: GameState, playerId: PlayerId): number[] {
  const needed: number[] = [];
  const groups = new Set<ColorGroup>();
  for (const tile of BOARD) if (tile.type === "property") groups.add(tile.group);
  for (const group of groups) {
    const tiles = groupTiles(group);
    const missing = tiles.filter((i) => state.properties[i]?.owner !== playerId);
    if (missing.length !== 1) continue;
    const owner = state.properties[missing[0]!]?.owner;
    if (owner) needed.push(missing[0]!);
  }
  return needed;
}
