import type { GameEvent } from "../actions.js";
import type { TaxTile } from "../board.js";
import type { GameState, Player } from "../types.js";
import { payFee, transfer } from "./money.js";

/** Pay the tax on a tax tile (into the Holiday pot when that setting is on). */
export function payTax(draft: GameState, player: Player, tile: TaxTile): GameEvent[] {
  return payFee(draft, player, tile.amount, "tax", tile.index);
}

/** On landing on Holiday: collect the pot, when that setting is on. */
export function collectHolidayPot(draft: GameState, player: Player, tileIndex: number): GameEvent[] {
  if (!draft.settings.holidayPot) return [];
  return transfer(draft, "pot", player.id, draft.holidayPot, "holidayPot", tileIndex);
}
