/**
 * Plays the bots of a local game (docs/BOTS.md, sections 5, 6 and 12.5).
 *
 * A bot is a player, not a rule: each time the game is still (nothing playing
 * on the screen) this asks the brain what a bot would do now, waits as long
 * as a person would (`botDelay`), and sends the move through `act` like a
 * button press. A new state, or events starting to play, cancels the wait and
 * asks again, so a bot never acts on a game that has moved on.
 *
 * Who moves: a bot that has an offer to answer; in an auction, any bot that
 * wants to bid (the first of their delays to run out); otherwise the bot whose
 * turn it is.
 */
import { useEffect, useRef } from "react";
import { nextBotMove, type BotMemory, type BotSeats, type GameAction, type GameState, type PlayerId } from "@game/shared";

export type { BotSeats };

/**
 * Runs the bots of `bots` in the game `state`: while `busy` (events playing) or the game is over, none
 * moves. `act` sends a move as a player.
 */
export function useLocalBots(
  state: GameState | null,
  busy: boolean,
  bots: BotSeats,
  memories: ReadonlyMap<PlayerId, BotMemory>,
  act: (action: GameAction, playerId: PlayerId) => Promise<void>,
  /** Online: tells the room which offer a bot has open while it "reads" it (null: none), as a person's screen does. */
  reading?: (playerId: PlayerId, offerId: number | null) => void,
): void {
  const actRef = useRef(act);
  actRef.current = act;
  const readingRef = useRef(reading);
  readingRef.current = reading;
  const hasBots = Object.keys(bots).length > 0;
  useEffect(() => {
    if (!state || !hasBots || busy || state.status !== "playing") return;
    const move = nextBotMove(state, bots, memories, Math.random);
    if (!move) return;
    const { action, playerId } = move;
    const offerId = action.type === "acceptTrade" || action.type === "declineTrade" ? action.offerId : null;
    if (offerId !== null) readingRef.current?.(playerId, offerId);
    const timer = setTimeout(() => void actRef.current(action, playerId), move.delayMs);
    return () => {
      clearTimeout(timer);
      if (offerId !== null) readingRef.current?.(playerId, null);
    };
    // `bots` and `memories` don't change during a game; a new state or a finished playback asks again.
  }, [state, busy, hasBots]); // eslint-disable-line react-hooks/exhaustive-deps
}
