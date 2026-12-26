/** Moves for the tests of the store: a move the rules refuse never gets into a game's list, so these are allowed ones. */
import type { GameAction, Move } from "@game/shared";
import type { RoomStore } from "../rooms.js";

/**
 * Plays `count` moves the rules allow at the start of a turn, whoever's turn it
 * is: an offer of $1 to the next player, then its withdrawal, and so on. The
 * turn never ends and nobody's money changes, so there can be any number.
 */
export function playMoves(store: RoomStore, code: string, count: number): Move[] {
  return Array.from({ length: count }, () => {
    const { players, currentPlayerIndex, offers } = store.followed(code)!.state;
    const from = players[currentPlayerIndex]!.id;
    const to = players[(currentPlayerIndex + 1) % players.length]!.id;
    const mine = offers.find((offer) => offer.from === from);
    const action: GameAction = mine
      ? { type: "cancelTrade", offerId: mine.id }
      : { type: "offerTrade", to, give: { cash: 1, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } };
    return store.move(code, from, action);
  });
}
