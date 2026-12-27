/**
 * The current player's tiles: grouped by colour set for the properties panel
 * (`manageGroups`), and one tile's build, sell and mortgage buttons for the
 * tile details window (`manageRow`). Whether a
 * button works, and why not, comes from the engine (`actionTiles`,
 * `actionRejection`); this only words and arranges it.
 */
import {
  BOARD,
  HOTEL,
  actionRejection,
  actionTiles,
  buildingSaleValue,
  counted,
  isOwnable,
  mortgageValue,
  ownedTiles,
  ownsWholeGroup,
  tileName,
  unmortgageCost,
  wordsOf,
  type ColorGroup,
  type GameAction,
  type GameState,
  type OwnableTile,
  type PlayerId,
  type Themed,
  type TileActionType,
} from "@game/shared";
import { GROUP_COLORS } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
import { capital } from "../game/words.js";

export interface ManageButton {
  action: Extract<GameAction, { tileIndex: number }>;
  label: string;
  enabled: boolean;
  /** Why it doesn't work now (from the engine), or null when it does. */
  reason: string | null;
}

export interface ManageRow {
  tileIndex: number;
  name: string;
  /** "No houses", "2 houses", "Hotel", "Mortgaged", "Earning rent". */
  status: string;
  mortgaged: boolean;
  /** 0–4 houses, 5 a hotel; 0 for stations and utilities. */
  buildings: number;
  buttons: ManageButton[];
  /** The most useful reason a Build or (un)mortgage button doesn't work, shown under the row. */
  hint: string | null;
}

export interface ManageGroup {
  title: string;
  /** The colour set's colour; null for stations and utilities. */
  color: string | null;
  /** The colour set ("orange"); null for stations and utilities. */
  group: ColorGroup | null;
  /** The player owns the whole colour set (they can build on it). */
  complete: boolean;
  rows: ManageRow[];
}

export const GROUP_NAMES: Record<ColorGroup, string> = {
  brown: "Brown",
  lightBlue: "Light blue",
  pink: "Pink",
  orange: "Orange",
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  darkBlue: "Dark blue",
};

/** "No houses", "1 house", "3 houses", "Hotel". */
export function buildingsText(buildings: number, game: Themed): string {
  const { house, hotel } = wordsOf(game);
  if (buildings >= HOTEL) return capital(hotel.one);
  return buildings === 0 ? `No ${house.many}` : counted(buildings, house);
}

type AllowedTiles = Record<TileActionType, Set<number>>;

/** For each tile action, the tiles the engine allows it on now. */
function allowedTiles(state: GameState, playerId: PlayerId): AllowedTiles {
  const allowed = (type: TileActionType) => new Set(actionTiles(state, playerId, type));
  return {
    build: allowed("build"),
    sellBuilding: allowed("sellBuilding"),
    mortgage: allowed("mortgage"),
    unmortgage: allowed("unmortgage"),
  };
}

/**
 * One tile's status and buttons for `playerId`, or null if they don't own it.
 */
export function manageRow(state: GameState, playerId: PlayerId, tileIndex: number): ManageRow | null {
  const tile = BOARD[tileIndex];
  if (!tile || !isOwnable(tile) || state.properties[tileIndex]?.owner !== playerId) return null;
  return rowFor(state, playerId, tile, allowedTiles(state, playerId));
}

function rowFor(state: GameState, playerId: PlayerId, tile: OwnableTile, allowed: AllowedTiles): ManageRow {
  const button = (action: ManageButton["action"], label: string): ManageButton => {
    const enabled = allowed[action.type].has(action.tileIndex);
    return { action, label, enabled, reason: enabled ? null : (actionRejection(state, playerId, action)?.reason ?? null) };
  };
  const property = state.properties[tile.index]!;
  const tileIndex = tile.index;
  const money = property.mortgaged
    ? button({ type: "unmortgage", tileIndex }, `Unmortgage ${formatMoney(unmortgageCost(tile))}`)
    : button({ type: "mortgage", tileIndex }, `Mortgage +${formatMoney(mortgageValue(tile))}`);

  if (tile.type !== "property") {
    return {
      tileIndex,
      name: tileName(state, tileIndex),
      status: property.mortgaged ? "Mortgaged" : "Earning rent",
      mortgaged: property.mortgaged,
      buildings: 0,
      buttons: [money],
      hint: money.reason,
    };
  }
  const { buildings } = property;
  const { house, hotel } = wordsOf(state);
  const build = button(
    { type: "build", tileIndex },
    `Build ${buildings === HOTEL - 1 ? hotel.one : house.one} ${formatMoney(tile.houseCost)}`,
  );
  const sell = button(
    { type: "sellBuilding", tileIndex },
    `Sell ${buildings >= HOTEL ? hotel.one : house.one} +${formatMoney(buildingSaleValue(tile))}`,
  );
  return {
    tileIndex,
    name: tileName(state, tileIndex),
    status: property.mortgaged ? "Mortgaged" : buildingsText(buildings, state),
    mortgaged: property.mortgaged,
    buildings,
    buttons: [build, sell, money],
    hint: build.reason ?? money.reason,
  };
}

/** The player's tiles, grouped: colour sets in board order, then stations, then utilities. */
export function manageGroups(state: GameState, playerId: PlayerId): ManageGroup[] {
  const allowed = allowedTiles(state, playerId);

  const groups: ManageGroup[] = [];
  const groupFor = (title: string, tile: OwnableTile) => {
    let group = groups.find((g) => g.title === title);
    if (!group) {
      const colorGroup = tile.type === "property" ? tile.group : null;
      group = {
        title,
        color: colorGroup ? GROUP_COLORS[colorGroup] : null,
        group: colorGroup,
        complete: colorGroup !== null && ownsWholeGroup(state, playerId, tile.index),
        rows: [],
      };
      groups.push(group);
    }
    return group;
  };

  const tiles = ownedTiles(state, playerId)
    .map((index) => BOARD[index])
    .filter((tile): tile is OwnableTile => tile !== undefined && isOwnable(tile));
  // Colour sets first, then stations, then utilities, each in board order.
  const kindOrder = { property: 0, station: 1, utility: 2 };
  tiles.sort((a, b) => kindOrder[a.type] - kindOrder[b.type] || a.index - b.index);

  for (const tile of tiles) {
    const title =
      tile.type === "property" ? `${GROUP_NAMES[tile.group]} set` : tile.type === "station" ? "Stations" : "Utilities";
    groupFor(title, tile).rows.push(rowFor(state, playerId, tile, allowed));
  }
  return groups;
}
