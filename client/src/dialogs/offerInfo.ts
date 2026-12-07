/**
 * What the offer window and the waiting-offers list show, worked out from the
 * engine's state: which offer pops up next, what each side hands over, the
 * draft a changed offer starts from and the news of how offers ended. Whether
 * an answer is allowed is the engine's call (`actionRejection`).
 */
import {
  actionRejection,
  clonePlain,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerId,
  type TradeOffer,
  type TradeSide,
} from "@game/shared";
import { describeEvent } from "../game/describeEvent.js";
import { manageGroups } from "./manageInfo.js";
import type { TradeDraft } from "./tradeInfo.js";

/**
 * The offer to open by itself: the oldest one newer than `poppedUpTo`, the
 * highest id already opened. Ids only go up, so each offer pops up once, and a
 * changed offer (a new id) pops up again.
 */
export function nextPopup(offers: readonly TradeOffer[], poppedUpTo: number): TradeOffer | undefined {
  return offers.find((offer) => offer.id > poppedUpTo);
}

/** One tile in an offer, as it stands now. */
export interface OfferTile {
  tileIndex: number;
  name: string;
  /** The colour set's colour; null for stations and utilities. */
  color: string | null;
  mortgaged: boolean;
}

/** The tiles `ownerId` hands over in `side`, in the order of the properties panel. */
export function offerTiles(state: GameState, ownerId: PlayerId, side: TradeSide): OfferTile[] {
  return manageGroups(state, ownerId).flatMap((group) =>
    group.rows
      .filter((row) => side.tiles.includes(row.tileIndex))
      .map((row) => ({ tileIndex: row.tileIndex, name: row.name, color: group.color, mortgaged: row.mortgaged })),
  );
}

export type AnswerType = "acceptTrade" | "declineTrade" | "counterTrade" | "cancelTrade";

/** The player a button in the offer window acts for: the sender cancels, the other one answers. */
export const actsFor = (offer: TradeOffer, type: AnswerType): PlayerId => (type === "cancelTrade" ? offer.from : offer.to);

/** Why the engine won't take this answer now, in its words, or null when it will. */
export function answerProblem(state: GameState, offer: TradeOffer, type: AnswerType): string | null {
  // A counter is asked about with the offer turned round: the change itself is checked as it is built.
  const action: GameAction =
    type === "counterTrade" ? { type, offerId: offer.id, give: offer.get, get: offer.give } : { type, offerId: offer.id };
  return actionRejection(state, actsFor(offer, type), action)?.reason ?? null;
}

/** Where "Change offer" starts: the same trade, seen from the answering player's side. */
export function counterDraft(offer: TradeOffer): TradeDraft {
  return { to: offer.from, give: clonePlain(offer.get), get: clonePlain(offer.give) };
}

const sameSide = (a: TradeSide, b: TradeSide): boolean =>
  a.cash === b.cash &&
  a.jailCards === b.jailCards &&
  a.tiles.length === b.tiles.length &&
  a.tiles.every((tile) => b.tiles.includes(tile));

/** Both drafts trade the same things (whatever order the tiles were ticked in). */
export const sameTrade = (a: TradeDraft, b: TradeDraft): boolean =>
  a.to === b.to && sameSide(a.give, b.give) && sameSide(a.get, b.get);

/**
 * The news to show after an action: how offers ended in it, if any did.
 * Otherwise the old news stays until a new offer or the next turn makes it stale.
 */
export function newsAfter(old: string[], events: readonly GameEvent[], state: GameState): string[] {
  const ended = tradeNews(events, state);
  if (ended.length > 0) return ended;
  const stale = ["turnStarted", "tradeOffered", "tradeCountered"];
  return events.some((event) => stale.includes(event.type)) ? [] : old;
}

/** How offers ended in these events, as sentences: accepted, declined, or cancelled automatically. */
export function tradeNews(events: readonly GameEvent[], state: GameState): string[] {
  return events
    .filter(
      (event) =>
        event.type === "tradeAccepted" ||
        event.type === "tradeDeclined" ||
        // Withdrawing is the player's own click: nothing to tell them.
        (event.type === "tradeCancelled" && event.reason !== undefined),
    )
    .flatMap((event) => describeEvent(event, state)?.text ?? []);
}
