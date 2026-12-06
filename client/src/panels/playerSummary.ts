/**
 * What the player panel shows for each player, worked out from the view.
 * Pure, so it can be tested; it reads the state and decides no rules.
 */
import { BOARD, MAX_JAIL_ROLLS, ownedTiles, type GameState, type Player } from "@game/shared";
import { GROUP_COLORS, tileIcon } from "../board/theme.js";

export interface PropertyChip {
  tileIndex: number;
  name: string;
  /** Group colour for properties; null for stations and utilities (they show an icon). */
  color: string | null;
  icon: string | null;
  mortgaged: boolean;
}

/** Small labels under a player's name. */
export function playerBadges(player: Player): string[] {
  if (player.bankrupt) return ["Bankrupt"];
  const badges: string[] = [];
  if (player.inJail) {
    // jailTurns counts failed rolls, so the next roll is attempt jailTurns + 1.
    const attempt = Math.min(player.jailTurns + 1, MAX_JAIL_ROLLS);
    badges.push(`In jail · attempt ${attempt} of ${MAX_JAIL_ROLLS}`);
  }
  const cards = player.jailCards.length;
  if (cards > 0) badges.push(cards === 1 ? "1 jail card" : `${cards} jail cards`);
  return badges;
}

/** The tiles a player owns, in board order (so colour groups sit together). */
export function propertyChips(view: GameState, playerId: string): PropertyChip[] {
  return ownedTiles(view, playerId).flatMap((index) => {
    const tile = BOARD[index];
    if (!tile) return [];
    return [
      {
        tileIndex: index,
        name: tile.name,
        color: tile.type === "property" ? GROUP_COLORS[tile.group] : null,
        icon: tile.type === "property" ? null : tileIcon(tile),
        mortgaged: view.properties[index]?.mortgaged ?? false,
      },
    ];
  });
}
