/**
 * Leaving the game. Going bankrupt: any player may on their own turn; one who
 * owes another player only once there is nothing left to sell or mortgage.
 * Being removed: online, the server takes a player out (they left, lost the
 * connection or didn't play in time), at any moment. The last player left wins.
 */
import type { GameEvent } from "../actions.js";
import { activePlayers, getPlayer, ownedTiles } from "../selectors.js";
import type { GameState, Player, PlayerId, RemovalReason } from "../types.js";
import { wordsOf } from "../words.js";
import { closeAuction } from "./auction.js";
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
    return `You owe ${name}: sell your ${wordsOf(state).house.many} and mortgage your tiles first`;
  }
  return null;
}

/**
 * Take `player` (whose turn it is) out of the game. Owing a player, their
 * property goes to that player, mortgages and all; otherwise it goes back to
 * the bank, free to be bought again. Their cash goes to the bank, their jail
 * cards are cancelled (counted as drawn, back from the deck's next round), and debts from and to them are struck off. Then the
 * turn passes, or with one player left the game ends. Call only after
 * `checkBankruptcy` passes. Changes `draft`.
 */
export function declareBankruptcy(draft: GameState, player: Player): GameEvent[] {
  const creditorId = bankruptcyCreditor(draft, player.id);
  const { events, tiles } = leave(draft, player, creditorId);
  events.push({ type: "wentBankrupt", playerId: player.id, creditorId, tiles });
  const [winner, another] = activePlayers(draft);
  return [...events, ...(another ? endTurn(draft) : endGame(draft, winner!))];
}

/** Why the server can't take `playerId` out of the game now, or null if it can. */
export function checkRemoval(state: GameState, playerId: PlayerId): string | null {
  const player = getPlayer(state, playerId);
  if (!player) return "That player is not in this game";
  if (player.bankrupt) return `${player.name} is already out of the game`;
  return null;
}

/**
 * The server takes `player` out of the game (online, SPEC.md Part 2, C2), on
 * anyone's turn: as in a bankruptcy to the bank, their cash and property go
 * back to the bank, and debts from and to them are struck off. A bid of theirs
 * in an auction is withdrawn. If it was their turn, an auction of their tile
 * ends as usual (the highest bidder buys it) and the turn passes. With one
 * player left, the game ends. Call only after `checkRemoval` passes. Changes
 * `draft`.
 */
export function removePlayer(draft: GameState, player: Player, reason: RemovalReason): GameEvent[] {
  const events: GameEvent[] = [];
  const stage = draft.turn.stage;
  if (stage.type === "auction" && stage.highBidderId === player.id) {
    draft.turn.stage = { ...stage, highBid: 0, highBidderId: null };
  }
  const theirTurn = draft.players[draft.currentPlayerIndex] === player;
  if (theirTurn && stage.type === "auction") events.push(...closeAuction(draft));

  const left = leave(draft, player, null);
  events.push(...left.events);
  player.removed = reason;
  events.push({ type: "playerRemoved", playerId: player.id, reason, tiles: left.tiles });

  const [winner, another] = activePlayers(draft);
  if (!another) return [...events, ...endGame(draft, winner!)];
  return theirTurn ? [...events, ...endTurn(draft)] : events;
}

/**
 * Takes `player` out: cash to the bank, tiles to `creditorId` (mortgages and
 * all) or back to the bank (free to be bought again), jail cards cancelled
 * (counted as drawn, back from the deck's next round), debts from and to them
 * struck off. Returns the payment events and the tiles they held.
 */
function leave(draft: GameState, player: Player, creditorId: PlayerId | null): { events: GameEvent[]; tiles: number[] } {
  const events = transfer(draft, player.id, "bank", player.cash, "bankruptcy");
  const tiles = ownedTiles(draft, player.id);
  for (const index of tiles) {
    const property = draft.properties[index]!;
    property.owner = creditorId;
    // An unowned tile has no mortgage and no houses.
    if (!creditorId) Object.assign(property, { buildings: 0, mortgaged: false });
  }
  Object.assign(player, { bankrupt: true, jailCards: [], inJail: false, jailTurns: 0, onHoliday: false, incomeThisRound: 0 });
  draft.outOrder.push(player.id);
  draft.debts = draft.debts.filter((debt) => debt.from !== player.id && debt.to !== player.id);
  return { events, tiles };
}
