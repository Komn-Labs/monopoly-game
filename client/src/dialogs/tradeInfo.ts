/**
 * What the trade window shows, worked out from the engine's state: the offer
 * being built (a draft), the tiles each side can offer and the engine's
 * reason when the offer can't be sent. Nothing here decides whether an offer
 * is allowed: that is `actionRejection` and `checkOffer`.
 */
import {
  BOARD,
  actionRejection,
  applyAction,
  availableActions,
  checkOffer,
  emptySide,
  getPlayer,
  isOwnable,
  ownsWholeGroup,
  type GameAction,
  type GameState,
  type Player,
  type PlayerId,
  type ColorGroup,
  type TradeOffer,
  type TradeSide,
} from "@game/shared";
import { sideText } from "../game/describeEvent.js";
import { manageGroups, type ManageGroup } from "./manageInfo.js";

/** The offer being built: what the current player gives and asks from `to`. */
export interface TradeDraft {
  to: PlayerId;
  give: TradeSide;
  get: TradeSide;
}

export const newDraft = (to: PlayerId): TradeDraft => ({ to, give: emptySide(), get: emptySide() });

/** The same draft, made to another player: what was asked for is cleared. */
export function withPartner(draft: TradeDraft, to: PlayerId): TradeDraft {
  return to === draft.to ? draft : { to, give: draft.give, get: emptySide() };
}

/** `side` with the tile ticked, or unticked when it already is. */
export function toggleTile(side: TradeSide, tileIndex: number): TradeSide {
  const tiles = side.tiles.includes(tileIndex) ? side.tiles.filter((i) => i !== tileIndex) : [...side.tiles, tileIndex];
  return { ...side, tiles: tiles.sort((a, b) => a - b) };
}

/** A whole number of dollars from what was typed, never below 0 (blank or nonsense is 0). */
export function parseCash(text: string): number {
  const amount = Math.floor(Number(text));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export const withCash = (side: TradeSide, cash: number): TradeSide => ({ ...side, cash: Math.max(0, Math.floor(cash)) });

/** `side` with `count` jail cards, kept between 0 and `most`. */
export const withJailCards = (side: TradeSide, count: number, most: number): TradeSide => ({
  ...side,
  jailCards: Math.min(Math.max(0, count), Math.max(0, most)),
});

/** What the draft is sent as: a new offer, or the answer to offer `answering` (a counter). */
export const offerAction = (draft: TradeDraft, answering?: number): GameAction =>
  answering === undefined
    ? { type: "offerTrade", to: draft.to, give: draft.give, get: draft.get }
    : { type: "counterTrade", offerId: answering, give: draft.give, get: draft.get };

/** The players the current player can trade with, in turn order after them. */
export function tradePartnerList(state: GameState, playerId: PlayerId): Player[] {
  const from = state.players.findIndex((p) => p.id === playerId);
  const ordered = [...state.players.slice(from + 1), ...state.players.slice(0, Math.max(from, 0))];
  return ordered.filter((p) => p.id !== playerId && !p.bankrupt);
}

/** The engine lists `offerTrade` for the player now: the Trade buttons work. */
export function canOfferTrade(state: GameState, playerId: PlayerId): boolean {
  return availableActions(state, playerId).includes("offerTrade");
}

/** Why the engine won't take this draft now, in its words, or null when it will (even an empty one: "Offer or ask for something"). */
export function offerProblem(state: GameState, fromId: PlayerId, draft: TradeDraft, answering?: number): string | null {
  return actionRejection(state, fromId, offerAction(draft, answering))?.reason ?? null;
}

/** Nothing is ticked or typed yet. */
export const isEmptyDraft = (draft: TradeDraft): boolean =>
  [draft.give, draft.get].every((s) => s.cash === 0 && s.jailCards === 0 && s.tiles.length === 0);

/** A tile one side can put in, with the engine's reason when it can't. */
export interface TradeTile {
  tileIndex: number;
  name: string;
  mortgaged: boolean;
  buildings: number;
  /** Why the engine won't have this tile in a trade (a set with buildings), or null. */
  locked: string | null;
}

export interface TradeTileGroup extends Omit<ManageGroup, "rows"> {
  rows: TradeTile[];
}

/**
 * `ownerId`'s tiles grouped like the properties panel, each with the engine's
 * answer to "may this tile be in a trade?": a one-tile offer from the current
 * player (`fromId`) to `toId`, on the side the owner is on.
 */
export function tradeTileGroups(state: GameState, ownerId: PlayerId, fromId: PlayerId, toId: PlayerId): TradeTileGroup[] {
  const owner = ownerId === fromId ? "give" : "get";
  return manageGroups(state, ownerId).map((group) => ({
    ...group,
    rows: group.rows.map((row) => {
      const one: TradeSide = { cash: 0, tiles: [row.tileIndex], jailCards: 0 };
      const problem = owner === "give" ? checkOffer(state, fromId, toId, one, emptySide()) : checkOffer(state, fromId, toId, emptySide(), one);
      return { tileIndex: row.tileIndex, name: row.name, mortgaged: row.mortgaged, buildings: row.buildings, locked: problem };
    }),
  }));
}

/** What a trade would lead to: each player's cash, and the colour sets they would newly have whole. */
export interface TradeOutcome {
  cash: Record<PlayerId, number>;
  sets: Record<PlayerId, ColorGroup[]>;
}

/** The offer as it would turn out if it was accepted now, played by the engine on a copy; null when it can't be. */
export function offerOutcome(state: GameState, offer: TradeOffer): TradeOutcome | null {
  const done = applyAction(state, offer.to, { type: "acceptTrade", offerId: offer.id });
  if (!done.ok) return null;
  const sets = (game: GameState, id: PlayerId) =>
    new Set(BOARD.flatMap((tile) => (tile.type === "property" && ownsWholeGroup(game, id, tile.index) ? [tile.group] : [])));
  const outcome: TradeOutcome = { cash: {}, sets: {} };
  for (const id of [offer.from, offer.to]) {
    const before = sets(state, id);
    outcome.cash[id] = getPlayer(done.state, id)!.cash;
    outcome.sets[id] = [...sets(done.state, id)].filter((group) => !before.has(group));
  }
  return outcome;
}

/** The same for a draft: it is sent on a copy of the game, then accepted. Null while it can't be sent. */
export function draftOutcome(state: GameState, fromId: PlayerId, draft: TradeDraft, answering?: number): TradeOutcome | null {
  const sent = applyAction(state, fromId, offerAction(draft, answering));
  const offer = sent.ok ? sent.state.offers.at(-1) : undefined;
  return sent.ok && offer ? offerOutcome(sent.state, offer) : null;
}

/** Whether this one tile would give `playerId` a whole colour set they don't have yet. */
export function wouldComplete(state: GameState, playerId: PlayerId, tileIndex: number): boolean {
  const tile = BOARD[tileIndex];
  const property = state.properties[tileIndex];
  if (!tile || !isOwnable(tile) || !property || property.owner === playerId) return false;
  return ownsWholeGroup({ ...state, properties: { ...state.properties, [tileIndex]: { ...property, owner: playerId } } }, playerId, tileIndex);
}

/** "Ann gives Mudbrook and $30 and gets nothing". */
export function draftSummary(state: GameState, fromId: PlayerId, draft: TradeDraft): string {
  const name = getPlayer(state, fromId)?.name ?? "You";
  const tile = (index: number) => BOARD[index]?.name ?? `tile ${index}`;
  return `${name} gives ${sideText(draft.give, tile)} and gets ${sideText(draft.get, tile)}`;
}

/** "Ann offered Bob a trade: Mudbrook and $30 for North Station". */
export function offerText(state: GameState, offer: TradeOffer): string {
  const name = (id: PlayerId) => getPlayer(state, id)?.name ?? "Someone";
  const tile = (index: number) => BOARD[index]?.name ?? `tile ${index}`;
  return `${name(offer.from)} offered ${name(offer.to)} a trade: ${sideText(offer.give, tile)} for ${sideText(offer.get, tile)}`;
}
