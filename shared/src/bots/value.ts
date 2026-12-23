/**
 * What things are worth to a player, for the bot brain (brain.ts): a tile (its
 * price, more if it completes or blocks a colour set, stations by count), the
 * rent the player can see coming on its next roll, and the money it could
 * raise. Pure, and quick: a decision must take a few milliseconds at most.
 */
import { BOARD, BOARD_SIZE, buildingSaleValue, groupTiles, isOwnable, mortgageValue, type ColorGroup, type OwnableTile } from "../board.js";
import type { GameState, PlayerId, TradeSide } from "../types.js";
import { fullRent } from "../rules/rent.js";

/** How the tiles of a colour set are held, seen from one player. */
export interface SetStanding {
  size: number;
  /** Owned by the player. */
  mine: number;
  /** Owned by nobody. */
  free: number;
  /** Owned by others, by owner. */
  others: Map<PlayerId, number>;
}

export function setStanding(state: GameState, playerId: PlayerId, group: ColorGroup): SetStanding {
  const tiles = groupTiles(group);
  const standing: SetStanding = { size: tiles.length, mine: 0, free: 0, others: new Map() };
  for (const index of tiles) {
    const owner = state.properties[index]?.owner ?? null;
    if (owner === playerId) standing.mine++;
    else if (owner === null) standing.free++;
    else standing.others.set(owner, (standing.others.get(owner) ?? 0) + 1);
  }
  return standing;
}

/** How many tiles of a kind (stations or utilities) a player owns. */
export function ownedOfType(state: GameState, playerId: PlayerId, type: "station" | "utility"): number {
  return BOARD.filter((tile) => tile.type === type && state.properties[tile.index]?.owner === playerId).length;
}

/**
 * What `tileIndex` is worth to `playerId` if they were to get it now, in
 * dollars, starting from its price:
 *   - a property that completes their set is worth about twice its price
 *     (houses can go up), one on the way to a set more, one that stops
 *     someone else completing theirs more too, and one in a set already
 *     split between others a little less;
 *   - a station is worth more the more stations they own, a utility likewise.
 */
export function tileValue(state: GameState, playerId: PlayerId, tileIndex: number): number {
  const tile = BOARD[tileIndex];
  if (!tile || !isOwnable(tile)) return 0;
  if (tile.type === "station") return Math.round(tile.price * (1 + 0.3 * ownedOfType(state, playerId, "station")));
  if (tile.type === "utility") return Math.round(tile.price * (0.75 + 0.35 * ownedOfType(state, playerId, "utility")));

  const standing = setStanding(state, playerId, tile.group);
  // Seen as if this tile were still to be had: leave it out of whoever holds it now.
  const holder = state.properties[tileIndex]?.owner ?? null;
  if (holder === playerId) standing.mine--;
  else if (holder !== null) standing.others.set(holder, (standing.others.get(holder) ?? 1) - 1);
  else standing.free--;
  const othersTotal = [...standing.others.values()].reduce((sum, n) => sum + n, 0);
  const mostByOne = Math.max(0, ...standing.others.values());

  let factor = 1;
  if (standing.mine === standing.size - 1) factor = 2.2; // completes the set
  else if (mostByOne === standing.size - 1) factor = 1.7; // blocks a set someone is one tile from
  else if (standing.mine > 0 && othersTotal === 0) factor = 1.4; // on the way to a set
  else if (standing.mine === 0 && standing.others.size === 1) factor = 1.25; // its first tile in a set one other has started: blocks it, for now
  else if (standing.mine === 0 && othersTotal === 0) factor = 1.2; // its first tile in an untouched set
  else factor = 0.9; // a set already split between owners: nobody completes it without trading
  return Math.round(tile.price * factor);
}

/** The chance of each dice total, 2 to 12. */
const ROLL_CHANCE: readonly number[] = Array.from({ length: 13 }, (_, total) => (total < 2 ? 0 : (6 - Math.abs(7 - total)) / 36));

/**
 * The rent `playerId` can see coming on their next roll, from where they
 * stand: the most they could have to pay (`worst`) and what they pay on
 * average (`expected`). Rent the owner can't charge (a mortgage, the owner in
 * jail with that setting off) doesn't count.
 */
export function rentAhead(state: GameState, playerId: PlayerId): { worst: number; expected: number } {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { worst: 0, expected: 0 };
  let worst = 0;
  let expected = 0;
  for (let total = 2; total <= 12; total++) {
    const tile = BOARD[(player.position + total) % BOARD_SIZE]!;
    const rent = rentFor(state, playerId, tile, total);
    worst = Math.max(worst, rent);
    expected += rent * ROLL_CHANCE[total]!;
  }
  return { worst, expected: Math.round(expected) };
}

/** What landing on `tile` with a roll of `dice` costs `playerId` now (0 if it's theirs, free or waived). */
function rentFor(state: GameState, playerId: PlayerId, tile: (typeof BOARD)[number], dice: number): number {
  if (!isOwnable(tile)) return 0;
  const property = state.properties[tile.index];
  const ownerId = property?.owner;
  if (!property || !ownerId || ownerId === playerId || property.mortgaged) return 0;
  const owner = state.players.find((p) => p.id === ownerId);
  if (!owner || owner.bankrupt) return 0;
  if (owner.inJail && !state.settings.collectRentInJail) return 0;
  return fullRent(state, tile as OwnableTile, ownerId, dice).amount;
}

/**
 * The money `playerId` could raise without leaving the game: every building
 * sold back, then every tile mortgaged. Their cash is not included.
 */
export function raisableMoney(state: GameState, playerId: PlayerId): number {
  let money = 0;
  for (const tile of BOARD) {
    if (!isOwnable(tile)) continue;
    const property = state.properties[tile.index];
    if (property?.owner !== playerId) continue;
    if (tile.type === "property") money += property.buildings * buildingSaleValue(tile);
    if (!property.mortgaged) money += mortgageValue(tile);
  }
  return money;
}

/** How much of the board is bought (0 to 1), and whether anyone but `playerId` has houses: how dangerous a lap is. */
export function boardDanger(state: GameState, playerId: PlayerId): { bought: number; othersBuilt: boolean } {
  let ownable = 0;
  let owned = 0;
  let othersBuilt = false;
  for (const tile of BOARD) {
    if (!isOwnable(tile)) continue;
    ownable++;
    const property = state.properties[tile.index];
    if (property?.owner) {
      owned++;
      if (property.owner !== playerId && property.buildings > 0) othersBuilt = true;
    }
  }
  return { bought: owned / ownable, othersBuilt };
}

// ---------------------------------------------------------------------------
// Trades: what a whole deal is worth to a player.
// ---------------------------------------------------------------------------

/** What a "get out of jail" card is worth, in dollars. */
export const JAIL_CARD_VALUE = 50;

/** Who owns each tile once a trade is done: `give` goes from `from` to `to`, `get` the other way. */
function ownersAfter(state: GameState, from: PlayerId, to: PlayerId, give: TradeSide, get: TradeSide): (index: number) => PlayerId | null {
  const moved = new Map<number, PlayerId>();
  for (const index of give.tiles) moved.set(index, to);
  for (const index of get.tiles) moved.set(index, from);
  return (index) => moved.get(index) ?? state.properties[index]?.owner ?? null;
}

/**
 * What the tiles `playerId` owns are worth to them, when `ownerOf` says who
 * owns what: a whole colour set about twice its price; a tile of a set
 * someone else is one short of (a block), or of a set it is one short of
 * itself, more than its price; stations and utilities by how many they own;
 * a mortgaged tile a little less. The same measure as `tileValue`, seen from
 * the owner's side.
 */
export function holdingsValue(state: GameState, playerId: PlayerId, ownerOf: (index: number) => PlayerId | null): number {
  let total = 0;
  const stations = BOARD.filter((t) => t.type === "station" && ownerOf(t.index) === playerId).length;
  const utilities = BOARD.filter((t) => t.type === "utility" && ownerOf(t.index) === playerId).length;
  for (const tile of BOARD) {
    if (!isOwnable(tile) || ownerOf(tile.index) !== playerId) continue;
    let factor: number;
    if (tile.type === "station") factor = 1 + 0.3 * (stations - 1);
    else if (tile.type === "utility") factor = 0.75 + 0.35 * (utilities - 1);
    else {
      const tiles = groupTiles(tile.group);
      const counts = new Map<PlayerId | null, number>();
      for (const index of tiles) counts.set(ownerOf(index), (counts.get(ownerOf(index)) ?? 0) + 1);
      const mine = counts.get(playerId) ?? 0;
      const othersMost = Math.max(0, ...[...counts].filter(([id]) => id !== null && id !== playerId).map(([, n]) => n));
      if (mine === tiles.length) factor = 2.2;
      else if (mine === 1 && othersMost === tiles.length - 1) factor = 1.7; // the one tile that stops their set
      else if (othersMost > 0 && mine > 0) factor = mine === tiles.length - 1 && othersMost === 1 ? 1.3 : 0.9; // a split set
      else factor = mine >= 2 ? 1.4 : 1.2; // nobody else is in it: on the way to a set
    }
    let value = tile.price * factor;
    if (state.properties[tile.index]?.mortgaged) value -= tile.price * 0.1; // the fee to lift it
    total += value;
  }
  return total;
}

/**
 * What the trade is worth to `playerId`, in dollars (negative: they lose by
 * it): `from` gives `give` and gets `get` from `to`, and `playerId` is one of
 * the two. Tiles count for what they are worth in their hands before and
 * after (so a tile that completes a set, or hands one over, counts for much
 * more than its price); cash and jail cards at face value.
 */
export function tradeGain(state: GameState, playerId: PlayerId, from: PlayerId, to: PlayerId, give: TradeSide, get: TradeSide): number {
  const before = holdingsValue(state, playerId, (index) => state.properties[index]?.owner ?? null);
  const after = holdingsValue(state, playerId, ownersAfter(state, from, to, give, get));
  const sign = playerId === from ? 1 : -1; // what `from` gives is what `to` gets
  const cash = sign * (get.cash - give.cash);
  const cards = sign * (get.jailCards - give.jailCards) * JAIL_CARD_VALUE;
  return Math.round(after - before + cash + cards);
}

/**
 * The colour sets the trade leaves `receiverId` owning whole that they didn't
 * own whole before (the tile groups), seen as if `from` gave `give` and got `get`.
 */
export function setsCompletedBy(state: GameState, receiverId: PlayerId, from: PlayerId, to: PlayerId, give: TradeSide, get: TradeSide): ColorGroup[] {
  const before = (index: number) => state.properties[index]?.owner ?? null;
  const after = ownersAfter(state, from, to, give, get);
  const groups = new Set<ColorGroup>();
  for (const tile of BOARD) if (tile.type === "property") groups.add(tile.group);
  return [...groups].filter((group) => {
    const tiles = groupTiles(group);
    return tiles.every((i) => after(i) === receiverId) && !tiles.every((i) => before(i) === receiverId);
  });
}
