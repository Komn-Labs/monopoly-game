/**
 * What happened in a game, for its record (docs/ADMIN.md, section 6): counted
 * once, when it is over, by playing its moves again from the start and reading
 * the engine's events. So nothing is tracked during play, and the rules stay in
 * the engine. Nothing here says who did it.
 */
import {
  BOARD,
  BOARD_SIZE,
  applyMove,
  ownsWholeGroup,
  startOnlineGame,
  type ColorGroup,
  type GameEvent,
  type GameStart,
  type GameState,
  type Move,
  type PlayerId,
  type RemovalReason,
} from "@game/shared";
import { roundBegins } from "../rooms.js";

/** The numbers of a tile, in this order. */
export const TILE_NUMBERS = ["landed", "offered", "bought", "auctioned", "sold", "bids", "rent", "visits", "built", "mortgaged", "knockedOut", "spent"] as const;
export type TileNumber = (typeof TILE_NUMBERS)[number];

export interface Happened {
  rounds: number;
  turns: number;
  /** Houses and hotels built, auctions held, times in jail, trades offered (answered with another offer too) and agreed. */
  houses: number;
  auctions: number;
  jail: number;
  offers: number;
  trades: number;
  /** The round of the first full colour set, and of the first player out; null: there was none. */
  firstSet: number | null;
  firstOut: number | null;
  /** The colour set that brought the winner the most rent while it was whole. */
  winnerSet: ColorGroup | null;
  /** Each player the server took out, and the round. */
  removals: Array<[reason: RemovalReason, round: number]>;
  /** The money in hand of the average player still in the game, when each round began. */
  money: number[];
  /** How often each dice total came, from 2 to 12. */
  dice: number[];
  /** For each tile its `TILE_NUMBERS`. */
  tiles: number[][];
}

/** Moves played again before other games get their turn: about 20 ms (measured in Node). */
export const MOVES_AT_ONCE = 500;
/** Rounds whose money is kept: few games are longer, and a record must stay small. */
export const ROUNDS_KEPT = 120;

const SETS = [...new Set(BOARD.flatMap((tile) => (tile.type === "property" ? [tile.group] : [])))];

/** Counts a game. It pauses (`yield`) after every `MOVES_AT_ONCE` moves. */
export function* retell(start: GameStart, moves: readonly Move[]): Generator<void, Happened> {
  let state = startOnlineGame(start);
  const told: Happened = {
    rounds: 1, turns: 0, houses: 0, auctions: 0, jail: 0, offers: 0, trades: 0, firstSet: null, firstOut: null, winnerSet: null, removals: [],
    money: [inHand(state)], dice: Array<number>(11).fill(0), tiles: Array.from({ length: BOARD_SIZE }, () => TILE_NUMBERS.map(() => 0)),
  };
  /** The rent of each player's whole sets. */
  const rents = new Map<string, number>();
  let played = 0;
  for (const move of moves) {
    if (++played % MOVES_AT_ONCE === 0) yield;
    const result = applyMove(state, move);
    // Only in the lists of games from before issue #243: it changed nothing.
    if (!result.ok) continue;
    const before = state;
    state = result.state;
    for (const event of result.events) count(event, told, rents, before, state, result.events);
    if (roundBegins(before, state)) {
      told.rounds++;
      if (told.money.length < ROUNDS_KEPT) told.money.push(inHand(state));
    }
  }
  told.turns = state.turn.number;
  if (state.winnerId) {
    let most = 0;
    for (const set of SETS) {
      const rent = rents.get(`${state.winnerId}/${set}`) ?? 0;
      if (rent > most) [most, told.winnerSet] = [rent, set];
    }
  }
  return told;
}

function count(event: GameEvent, told: Happened, rents: Map<string, number>, before: GameState, after: GameState, events: readonly GameEvent[]): void {
  const add = (tileIndex: number, what: TileNumber, by = 1) => void (told.tiles[tileIndex]![TILE_NUMBERS.indexOf(what)]! += by);
  switch (event.type) {
    case "diceRolled":
      told.dice[event.dice[0] + event.dice[1] - 2]!++;
      break;
    case "moved":
      add(event.to, "landed");
      break;
    case "bought":
      add(event.tileIndex, "offered");
      add(event.tileIndex, "bought");
      add(event.tileIndex, "spent", event.price);
      wholeSet(told, after, event.playerId, [event.tileIndex]);
      break;
    case "declined":
      add(event.tileIndex, "offered");
      break;
    case "auctionStarted":
      told.auctions++;
      add(event.tileIndex, "auctioned");
      break;
    case "auctionWon":
      add(event.tileIndex, "sold");
      add(event.tileIndex, "bids", event.price);
      add(event.tileIndex, "spent", event.price);
      wholeSet(told, after, event.playerId, [event.tileIndex]);
      break;
    case "payment": {
      if (event.reason !== "rent" || event.tileIndex === undefined) break;
      add(event.tileIndex, "rent", event.amount);
      // The rest of a rent that couldn't be paid at once is the same visit.
      if (!event.debt) add(event.tileIndex, "visits");
      const tile = BOARD[event.tileIndex]!;
      if (tile.type === "property" && ownsWholeGroup(before, event.to, event.tileIndex)) {
        const key = `${event.to}/${tile.group}`;
        rents.set(key, (rents.get(key) ?? 0) + event.amount);
      }
      break;
    }
    case "debtOwed": {
      // A visit by a player with no money at all.
      const { reason, tileIndex } = event;
      if (reason === "rent" && tileIndex !== undefined && !events.some((other) => other.type === "payment" && other.reason === "rent" && !other.debt)) add(tileIndex, "visits");
      break;
    }
    case "built":
      told.houses++;
      add(event.tileIndex, "built");
      add(event.tileIndex, "spent", event.cost);
      break;
    case "mortgaged":
      add(event.tileIndex, "mortgaged");
      break;
    case "wentToJail":
      told.jail++;
      break;
    case "tradeOffered":
    case "tradeCountered":
      told.offers++;
      break;
    case "tradeAccepted":
      told.trades++;
      wholeSet(told, after, event.from, event.get.tiles);
      wholeSet(told, after, event.to, event.give.tiles);
      break;
    case "wentBankrupt": {
      told.firstOut ??= told.rounds;
      // Owed to a player, so for the tile they stand on.
      const player = before.players.find(({ id }) => id === event.playerId)!;
      if (event.creditorId) add(player.position, "knockedOut");
      break;
    }
    case "playerRemoved":
      told.firstOut ??= told.rounds;
      told.removals.push([event.reason, told.rounds]);
      break;
  }
}

function wholeSet(told: Happened, state: GameState, owner: PlayerId, tiles: readonly number[]): void {
  if (tiles.some((tileIndex) => ownsWholeGroup(state, owner, tileIndex))) told.firstSet ??= told.rounds;
}

function inHand(state: GameState): number {
  const playing = state.players.filter((player) => !player.bankrupt);
  return playing.length === 0 ? 0 : Math.round(playing.reduce((sum, { cash }) => sum + cash, 0) / playing.length);
}
