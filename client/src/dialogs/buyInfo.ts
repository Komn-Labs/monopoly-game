/**
 * When a place is for sale, which card a screen shows in a theme with
 * pictures: the player deciding has the buttons, everyone else sees the same
 * card without them, and after buying the card stays, to build on or mortgage.
 * Pure: the facts are the engine's.
 */
import { getCurrentPlayer, type GameState, type PlayerId } from "@game/shared";
import { actsAs, type Viewer } from "../game/viewer.js";

/** The tile someone else is deciding to buy now, for this screen to look at; null if there is none. */
export function watchedSale(state: GameState, me: Viewer, busy: boolean): number | null {
  const { stage } = state.turn;
  if (busy || state.status === "finished" || stage.type !== "awaitingBuyDecision") return null;
  return actsAs(me, getCurrentPlayer(state).id) ? null : stage.tileIndex;
}

/** A player pressed Buy on this tile. */
export interface Purchase {
  playerId: PlayerId;
  tileIndex: number;
}

/** What to do with the card after Buy was pressed: "open" it once it is theirs, "wait" for that, or "drop" it (it wasn't bought). */
export function afterBuying(state: GameState, { playerId, tileIndex }: Purchase, busy: boolean): "open" | "wait" | "drop" {
  const { stage } = state.turn;
  // Online the move may still be on its way; refused, it can be pressed again.
  if (busy || (stage.type === "awaitingBuyDecision" && stage.tileIndex === tileIndex)) return "wait";
  return state.properties[tileIndex]?.owner === playerId ? "open" : "drop";
}
