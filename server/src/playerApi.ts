/**
 * Messages from the page that have nothing to do with the game's rules: they
 * stand here and not in shared/, as a change there makes a new game version,
 * which locks out every open page and every installed app until it is renewed.
 * Types only: the page is built from this file too (client/src/connection.ts).
 */
export interface OwnRequests {
  /** From a player who said that we may count them when they come back, each time they are in a game: the random number their browser keeps for that (client/src/game/counted.ts). */
  "player:counted": (number: string) => void;
  /** They don't want it any more. Answered once nothing of that number is left. */
  "player:forget": (number: string, reply: (answer: { ok: true }) => void) => void;
}
