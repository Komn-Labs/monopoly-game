/**
 * What the player panel shows for each player, worked out from the view.
 * Pure, so it can be tested; it reads the state and decides no rules.
 */
import { MAX_JAIL_ROLLS, amountOwed, counted, wordsOf, type GameState, type Player, type RemovalReason } from "@game/shared";

/** The badge of a player the server took out of an online game. */
const REMOVED: Record<RemovalReason, string> = {
  left: "Left the game",
  disconnected: "Removed · didn't come back",
  idle: "Removed · didn't play",
  kicked: "Kicked out",
};
import { jailAttempt } from "../game/actionLabels.js";
import { owedText } from "../game/debtText.js";

/** What a player's money reads: their cash, less anything they still owe (so a debtor shows below $0). */
export const balance = (view: GameState, player: Player): number => player.cash - amountOwed(view, player.id);

/** Small labels under a player's name. */
export function playerBadges(view: GameState, player: Player): string[] {
  if (player.removed) return [REMOVED[player.removed]];
  if (player.bankrupt) return ["Bankrupt"];
  const { fine, jail, jailCard, holiday } = wordsOf(view);
  const badges: string[] = [];
  const owed = owedText(view, player.id);
  if (owed) badges.push(`Owes ${owed}`);
  if (player.inJail) {
    const waiting = player.jailTurns >= MAX_JAIL_ROLLS;
    badges.push(`In ${jail.place} · ${waiting ? `${fine} to pay` : `attempt ${jailAttempt(player)} of ${MAX_JAIL_ROLLS}`}`);
  }
  if (player.onHoliday) badges.push(`On ${holiday} · misses next turn`);
  const cards = player.jailCards.length;
  if (cards > 0) badges.push(counted(cards, jailCard));
  return badges;
}
