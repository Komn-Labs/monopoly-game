/**
 * The questions asked before something that can't be taken back: going
 * bankrupt, starting a new game, and leaving one. Whether a question can still
 * be asked comes from the same facts as its button (`wayOut`).
 */
import { bankruptcyCreditor, getCurrentPlayer, type GameState, type PlayerId } from "@game/shared";
import { wayOut } from "./turnText.js";
import type { Viewer } from "./viewer.js";

/** What a player pressed and has not yet answered. */
export type Asked = { about: "bankruptcy"; playerId: PlayerId } | { about: "newGame" } | { about: "leave" };

export interface Question {
  title: string;
  /** What happens, a paragraph each. */
  text: string[];
  /** The safe button, and the one that does it. */
  stay: string;
  go: string;
}

/**
 * The words of a question, or null once there is nothing left to ask (the turn
 * passed, the game ended): then its window closes by itself.
 */
export function questionFor(asked: Asked, state: GameState, view: GameState, me: Viewer): Question | null {
  // A move that is playing doesn't close the window; its button waits instead.
  const way = wayOut(state, view, me, { busy: false });
  switch (asked.about) {
    case "bankruptcy": {
      if (way?.kind !== "bankruptcy" || way.blocked !== null || getCurrentPlayer(state).id !== asked.playerId) return null;
      const name = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? "someone";
      const creditor = bankruptcyCreditor(state, asked.playerId);
      const property = creditor ? `${name(creditor)} gets all your properties, mortgages and all.` : "Your properties go back to the bank.";
      return {
        title: "Declare bankruptcy?",
        text: [`${name(asked.playerId)} leaves the game. ${property}`, "This can’t be undone."],
        stay: "Keep playing",
        go: "Declare bankruptcy",
      };
    }
    case "newGame":
      if (me !== null || view.status === "finished") return null;
      return { title: "Start a new game?", text: ["The game you are playing now will be lost."], stay: "Keep playing", go: "Start a new game" };
    case "leave":
      if (way?.kind !== "leave" || view.status === "finished") return null;
      return { title: "Leave this game?", text: ["The others play on without you, and you can’t take your seat again."], stay: "Keep watching", go: "Leave game" };
  }
}
