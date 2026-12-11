/**
 * Which player this browser plays. On one screen it is every player (`null`):
 * everyone shares the mouse, so every button works for whoever it names.
 * Online it is one seat, and the screen offers only that player's buttons.
 * The engine still decides what is allowed; this only decides whose buttons
 * this screen shows.
 */
import type { PlayerId, TradeOffer } from "@game/shared";

/** The player this screen plays, or null for every player (one screen). */
export type Viewer = PlayerId | null;

/** A watcher's viewer: no player has this id, so no button is theirs (a room's watchers send no moves). */
export const NOBODY: PlayerId = "";

/** Whether this screen acts for `playerId`. */
export const actsAs = (me: Viewer, playerId: PlayerId | null | undefined): boolean =>
  playerId !== null && playerId !== undefined && (me === null || me === playerId);

/** The offers this screen may answer: those made to its player. */
export const offersToAnswer = (me: Viewer, offers: readonly TradeOffer[]): TradeOffer[] =>
  offers.filter((offer) => actsAs(me, offer.to));
