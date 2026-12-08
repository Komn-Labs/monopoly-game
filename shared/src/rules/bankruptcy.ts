/**
 * Going bankrupt: a player leaves the game. Any player may on their own turn;
 * one who owes another player only once there is nothing left to sell or
 * mortgage. The last player left wins.
 */
import type { GameEvent } from "../actions.js";
import { JAIL_CARD_ID } from "../cards.js";
import { activePlayers, getPlayer, ownedTiles } from "../selectors.js";
import type { GameState, Player } from "../types.js";
import { bankruptcyCreditor, canRaiseMoney } from "./debt.js";
import { transfer } from "./money.js";
import { endTurn } from "./turn.js";
import { endGame } from "./winning.js";

/** Why `player` can't declare bankruptcy now, or null if they can. */
export function checkBankruptcy(state: GameState, player: Player): string | null {
  if (activePlayers(state).length < 2) return "You are the last player in the game";
  const creditor = bankruptcyCreditor(state, player.id);
  if (creditor && canRaiseMoney(state, player)) {
    const name = getPlayer(state, creditor)?.name ?? "another player";
    return `You owe ${name}: sell your houses and mortgage your tiles first`;
  }
  return null;
}

/**
 * Take `player` (whose turn it is) out of the game. Owing a player, their
 * property goes to that player, mortgages and all; otherwise it goes back to
 * the bank, free to be bought again. Their cash goes to the bank, their jail
 * cards back to the decks, and debts from and to them are struck off. Then the
 * turn passes, or with one player left the game ends. Call only after
 * `checkBankruptcy` passes. Changes `draft`.
 */
export function declareBankruptcy(draft: GameState, player: Player): GameEvent[] {
  const creditorId = bankruptcyCreditor(draft, player.id);
  const events = transfer(draft, player.id, "bank", player.cash, "bankruptcy");

  const tiles = ownedTiles(draft, player.id);
  for (const index of tiles) {
    const property = draft.properties[index]!;
    property.owner = creditorId;
    // An unowned tile has no mortgage and no houses.
    if (!creditorId) Object.assign(property, { buildings: 0, mortgaged: false });
  }
  for (const deck of player.jailCards) draft.decks[deck].push(JAIL_CARD_ID[deck]);
  Object.assign(player, { bankrupt: true, jailCards: [], inJail: false, jailTurns: 0, onHoliday: false, incomeThisRound: 0 });
  draft.outOrder.push(player.id);
  draft.debts = draft.debts.filter((debt) => debt.from !== player.id && debt.to !== player.id);

  events.push({ type: "wentBankrupt", playerId: player.id, creditorId, tiles });
  const [winner, another] = activePlayers(draft);
  return [...events, ...(another ? endTurn(draft) : endGame(draft, winner!))];
}
