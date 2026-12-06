/**
 * What the player panel shows for each player, worked out from the view.
 * Pure, so it can be tested; it reads the state and decides no rules.
 */
import { BOARD, MAX_JAIL_ROLLS, ownedTiles, type GameState, type Player } from "@game/shared";
import { GROUP_COLORS, propertyStatus, tileIcon } from "../board/theme.js";
import { jailAttempt } from "../game/actionLabels.js";

export interface PropertyChip {
  tileIndex: number;
  name: string;
  /** Group colour for properties; null for stations and utilities (they show an icon). */
  color: string | null;
  icon: string | null;
  mortgaged: boolean;
  /** 0–4 houses, 5 for a hotel. */
  buildings: number;
  /** For the tooltip: "Mudbrook (2 houses)", "North Station (mortgaged)". */
  title: string;
}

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

/** The tiles a player owns, in board order (so colour groups sit together). */
export function propertyChips(view: GameState, playerId: string): PropertyChip[] {
  return ownedTiles(view, playerId).flatMap((index) => {
    const tile = BOARD[index];
    if (!tile) return [];
    const property = view.properties[index];
    const status = propertyStatus(property);
    return [
      {
        tileIndex: index,
        name: tile.name,
        color: tile.type === "property" ? GROUP_COLORS[tile.group] : null,
        icon: tile.type === "property" ? null : tileIcon(tile),
        mortgaged: property?.mortgaged ?? false,
        buildings: property?.buildings ?? 0,
        title: status ? `${tile.name} (${status})` : tile.name,
      },
    ];
  });
}
