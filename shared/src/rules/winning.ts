/**
 * The end of the game: the last player left wins. Also what each player is
 * worth, and the estimate of their chance of winning (SPEC.md, Part 1).
 */
import type { GameEvent } from "../actions.js";
import { BOARD, isOwnable, mortgageValue } from "../board.js";
import { activePlayers, ownedTiles } from "../selectors.js";
import type { GameState, Player, PlayerId } from "../types.js";
import { amountOwed } from "./debt.js";
import { fullRent } from "./rent.js";

/** Rent power counts the rent a player can expect over this many laps (tune after playtests). */
export const RENT_LAPS = 5;
/** An opponent lands on a given tile about once in this many laps. */
const LAPS_PER_LANDING = 7;
/** The dice total used for utility rent. */
const AVERAGE_ROLL = 7;

/**
 * What a player is worth: cash, their tiles at the price (half if mortgaged)
 * and buildings at cost, less what they owe. Money owed to them and jail cards
 * don't count.
 */
export function totalValue(state: GameState, playerId: PlayerId): number {
  let value = state.players.find((p) => p.id === playerId)?.cash ?? 0;
  for (const index of ownedTiles(state, playerId)) {
    const tile = BOARD[index]!;
    if (!isOwnable(tile)) continue;
    const { mortgaged, buildings } = state.properties[index]!;
    value += mortgaged ? mortgageValue(tile) : tile.price;
    if (tile.type === "property") value += tile.houseCost * buildings;
  }
  return value - amountOwed(state, playerId);
}

/** The rent a player can expect from the others in the next `RENT_LAPS` laps. Jail is ignored. */
function rentPower(state: GameState, playerId: PlayerId): number {
  const opponents = activePlayers(state).filter((p) => p.id !== playerId).length;
  let rent = 0;
  for (const index of ownedTiles(state, playerId)) {
    const tile = BOARD[index]!;
    if (!isOwnable(tile) || state.properties[index]!.mortgaged) continue;
    rent += fullRent(state, tile, playerId, AVERAGE_ROLL).amount;
  }
  return (rent * opponents * RENT_LAPS) / LAPS_PER_LANDING;
}

/**
 * Each player's estimated chance of winning (0 to 1), in player order: their
 * share of everyone's strength (total value plus rent power, never below 0).
 * Bankrupt players have 0 and the last player left has 1.
 */
export function winChances(state: GameState): number[] {
  const left = activePlayers(state).length;
  const strengths = state.players.map((p) =>
    p.bankrupt ? 0 : Math.max(0, totalValue(state, p.id) + rentPower(state, p.id)),
  );
  const total = strengths.reduce((sum, strength) => sum + strength, 0);
  // With nobody worth anything, those still in are level.
  if (total === 0) return state.players.map((p) => (p.bankrupt ? 0 : 1 / left));
  return strengths.map((strength) => strength / total);
}

/** Add a point to the history the end screen draws. Changes `draft` in place. */
export function recordChances(draft: GameState): void {
  draft.history.push({ turn: draft.turn.number, chances: winChances(draft) });
}

/**
 * `winner` is the last player left: the game is over. The turn doesn't pass;
 * the winner is left as the current player. Changes `draft` in place.
 */
export function endGame(draft: GameState, winner: Player): GameEvent[] {
  draft.status = "finished";
  draft.winnerId = winner.id;
  draft.currentPlayerIndex = draft.players.indexOf(winner);
  draft.turn = { ...draft.turn, doublesCount: 0, rollAgain: false, stage: { type: "awaitingEndTurn" } };
  recordChances(draft);
  return [{ type: "gameOver", winnerId: winner.id }];
}

/** Once the game is over, the players from 1st to last (the last to go out is 2nd); null before. */
export function finalPlaces(state: GameState): PlayerId[] | null {
  if (state.status !== "finished" || !state.winnerId) return null;
  return [state.winnerId, ...[...state.outOrder].reverse()];
}
