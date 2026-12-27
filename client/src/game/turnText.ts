/**
 * Words for the middle of the board and the buttons above the players: whose
 * turn it is as this screen's player reads it, and how they can leave the
 * game. The facts are the engine's; this only names them.
 */
import { actionRejection, getCurrentPlayer, wordsOf, type GameState } from "@game/shared";
import type { Viewer } from "./viewer.js";

/** "Your turn", "Ines’s turn", "You are in jail", "Ines wins the game". */
export function turnHeading(view: GameState, me: Viewer): string {
  const player = view.players[view.currentPlayerIndex];
  if (!player) return "";
  const mine = player.id === me;
  if (view.status === "finished") return mine ? "You win the game" : `${player.name} wins the game`;
  if (player.inJail) return `${mine ? "You are" : `${player.name} is`} in ${wordsOf(view).jail.place}`;
  return mine ? "Your turn" : `${player.name}’s turn`;
}

/** Under the dice while someone else plays: who the game waits for, or that this player is out of it. */
export function waitingLine(view: GameState, me: Viewer): string {
  const name = view.players[view.currentPlayerIndex]?.name ?? "the next player";
  if (view.players.find((p) => p.id === me)?.bankrupt) return "You are out of the game. Stay and watch, or leave when you like.";
  return `Waiting for ${name}…`;
}

/**
 * The way out of a game, beside the sound button. A player gives up by
 * declaring bankruptcy, and can leave only after it; a watcher just stops.
 */
export type WayOut =
  | { kind: "leave"; label: string }
  /** `blocked`: why not now, or null. `owing`: their debt holds it back, so their money should flash. */
  | { kind: "bankruptcy"; blocked: string | null; owing: boolean }
  /** On one screen, once the game is over: there is only a new game to start. */
  | null;

export function wayOut(state: GameState, view: GameState, me: Viewer, { busy, watching = false }: { busy: boolean; watching?: boolean }): WayOut {
  if (watching) return { kind: "leave", label: "Stop watching" };
  if (view.status === "finished") return me === null ? null : { kind: "leave", label: "Leave game" };
  if (view.players.find((p) => p.id === me)?.bankrupt) return { kind: "leave", label: "Leave game" };
  const current = getCurrentPlayer(state);
  const blocked = (reason: string, owing = false): WayOut => ({ kind: "bankruptcy", blocked: reason, owing });
  if (me !== null && current.id !== me) return blocked(`It’s ${current.name}’s turn. You can declare bankruptcy on your own turn.`);
  // On a screen shared by people, nobody declares for a computer player.
  if (current.bot) return blocked(`It’s ${current.name}’s turn, a computer player. You can declare bankruptcy on your own turn.`);
  if (busy) return blocked("Wait for the move to finish.");
  const refused = actionRejection(state, current.id, { type: "declareBankruptcy" });
  if (refused) return blocked(refused.reason, state.debts.some((debt) => debt.from === current.id));
  return { kind: "bankruptcy", blocked: null, owing: false };
}
