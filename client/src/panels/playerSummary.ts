/**
 * What the player panel shows for each player, worked out from the view.
 * Pure, so it can be tested; it reads the state and decides no rules.
 */
import { MAX_JAIL_ROLLS, type Player } from "@game/shared";
import { jailAttempt } from "../game/actionLabels.js";

/** Small labels under a player's name. */
export function playerBadges(player: Player): string[] {
  if (player.bankrupt) return ["Bankrupt"];
  const badges: string[] = [];
  if (player.inJail) badges.push(`In jail · attempt ${jailAttempt(player)} of ${MAX_JAIL_ROLLS}`);
  if (player.onHoliday) badges.push("On holiday · misses next turn");
  const cards = player.jailCards.length;
  if (cards > 0) badges.push(cards === 1 ? "1 jail card" : `${cards} jail cards`);
  return badges;
}
