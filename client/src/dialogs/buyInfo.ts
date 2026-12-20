/**
 * When a place is for sale, which card a screen shows in a theme with
 * pictures: the player deciding has the buttons, and everyone else sees the same
 * card without them. Once they have decided it goes; a click on the tile opens it.
 * Pure: the facts are the engine's.
 */
import { getCurrentPlayer, type GameState } from "@game/shared";
import { actsAs, type Viewer } from "../game/viewer.js";

/** The tile someone else is deciding to buy now, for this screen to look at; null if there is none. */
export function watchedSale(state: GameState, me: Viewer, busy: boolean): number | null {
  const { stage } = state.turn;
  if (busy || state.status === "finished" || stage.type !== "awaitingBuyDecision") return null;
  return actsAs(me, getCurrentPlayer(state).id) ? null : stage.tileIndex;
}
