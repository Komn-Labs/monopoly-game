/**
 * Plays an online room's bots (docs/BOTS.md, section 8). The room has one bot
 * runner, a person whose browser plays for all its bots: this does nothing in
 * every other browser. A bot's moves go to the server as `game:move` with `as`
 * (the bot's id), and every browser applies them like any other move.
 *
 * A bot's style and skill come from its seat id, so when another browser takes
 * over, the bots play the same way. What a bot remembers of its own offers
 * does not carry over.
 */
import { useMemo } from "react";
import { nextRandom, randomPersonality, seedRng, type BotMemory, type BotPersonality, type GameAction, type GameState, type PlayerId, type Room } from "@game/shared";
import { useLocalBots, type BotSeats } from "./useLocalBots.js";

/** The style and skill of the bot in this seat: always the same for the same seat. */
export function botPersonality(seatId: PlayerId): BotPersonality {
  const holder = { rng: seedRng(`bot ${seatId}`) };
  return randomPersonality(() => nextRandom(holder));
}

/** The bots this browser plays: all the room's bots when it is the runner, none otherwise. */
export function botsToRun(room: Room | null, me: PlayerId | null): BotSeats {
  if (!room || me === null || room.botRunner !== me) return {};
  return Object.fromEntries(room.seats.filter((seat) => seat.bot).map((seat) => [seat.id, botPersonality(seat.id)]));
}

export function useOnlineBots(
  state: GameState | null,
  busy: boolean,
  room: Room | null,
  me: PlayerId | null,
  memories: ReadonlyMap<PlayerId, BotMemory>,
  send: (action: GameAction, botId: PlayerId) => Promise<void>,
  reading: (botId: PlayerId, offerId: number | null) => void,
): void {
  const runner = room?.botRunner === me;
  const bots = useMemo(() => botsToRun(room, me), [room?.seats.length, runner, me]); // eslint-disable-line react-hooks/exhaustive-deps
  useLocalBots(state, busy, bots, memories, send, reading);
}
