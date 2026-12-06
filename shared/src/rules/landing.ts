import type { GameEvent } from "../actions.js";
import { BOARD } from "../board.js";
import type { GameState, Player } from "../types.js";
import { offerPurchase } from "./buying.js";
import { drawCard } from "./drawCard.js";
import { sendToJail } from "./jail.js";
import { chargeRent } from "./rent.js";
import { landOnHoliday, landOnTax } from "./tax.js";

/**
 * Apply the effect of the tile the player has just landed on. Called after
 * `draft.turn.stage` is set by `stageAfterMove`; a tile that needs a decision
 * (buying, Income Tax) or ends the turn (jail, Holiday) replaces that stage.
 * Changes `draft` and `player` in place.
 */
export function resolveLanding(draft: GameState, player: Player): GameEvent[] {
  const tile = BOARD[player.position]!;
  switch (tile.type) {
    case "property":
    case "station":
    case "utility":
      if (draft.properties[tile.index]?.owner === null) {
        offerPurchase(draft, tile);
        return [];
      }
      return chargeRent(draft, player, tile);
    case "tax":
      return landOnTax(draft, player, tile);
    case "goToJail":
      return sendToJail(draft, player, "goToJailTile");
    case "chance":
    case "chest":
      return drawCard(draft, player, tile.type, resolveLanding);
    case "holiday":
      return landOnHoliday(draft, player, tile.index);
    case "start":
    case "jail":
      return []; // Nothing happens (the Start bonus is paid while moving)
  }
}
