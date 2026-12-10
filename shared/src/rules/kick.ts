/**
 * Kicking a player who isn't playing (online, SPEC.md Part 2, C2). After 30 s
 * of the current player not playing, the server opens a vote (`openKick`).
 * Every other player still in the game may agree (`voteKick`); when all of
 * them have, the player is removed (reason `kicked`). A vote that isn't
 * unanimous removes nobody, and a move of the player's own, or the end of
 * their turn, closes it. The server decides only when the vote opens; the
 * count and the removal are rules, so every browser reaches the same game.
 */
import type { GameEvent } from "../actions.js";
import { activePlayers, getPlayer } from "../selectors.js";
import type { GameState, KickVote, Player, PlayerId } from "../types.js";
import { removePlayer } from "./bankruptcy.js";

/** The vote to kick the current player, if one is open and still about them and this turn. */
export function openKickVote(state: GameState): KickVote | null {
  const { kick } = state;
  const current = state.players[state.currentPlayerIndex];
  if (!kick || state.status !== "playing" || kick.playerId !== current?.id || kick.turn !== state.turn.number) return null;
  return kick;
}

/** The players whose agreement kicking `playerId` needs: all the others still in the game. */
export function kickVoters(state: GameState, playerId: PlayerId): Player[] {
  return activePlayers(state).filter((p) => p.id !== playerId);
}

/** Why the vote to kick `playerId` can't open now, or null if it can. */
export function checkOpenKick(state: GameState, playerId: PlayerId): string | null {
  const player = getPlayer(state, playerId);
  if (!player) return "That player is not in this game";
  if (player.bankrupt) return `${player.name} is already out of the game`;
  if (state.players[state.currentPlayerIndex] !== player) return `It isn't ${player.name}'s turn`;
  if (state.turn.stage.type === "auction") return "The game isn't waiting for one player in an auction";
  if (openKickVote(state)) return "The vote is already open";
  return null;
}

/** Opens the vote to kick `playerId` (whose turn it is). Call only after `checkOpenKick` passes. Changes `draft`. */
export function openKick(draft: GameState, playerId: PlayerId): GameEvent[] {
  draft.kick = { playerId, turn: draft.turn.number, votes: [] };
  return [{ type: "kickOpened", playerId }];
}

/** Why `player` can't vote to kick now, or null if they can. */
export function checkVoteKick(state: GameState, player: Player): string | null {
  const kick = openKickVote(state);
  if (!kick) return "There is no vote to kick anyone";
  if (state.turn.stage.type === "auction") return "Wait for the auction to finish";
  if (kick.playerId === player.id) return "You can't vote on your own kick";
  if (kick.votes.includes(player.id)) return "You have already voted";
  return null;
}

/** `player` agrees to kick. Whether that was the last vote is settled by `settleKick`. Call only after `checkVoteKick` passes. Changes `draft`. */
export function voteKick(draft: GameState, player: Player): GameEvent[] {
  const kick = draft.kick!;
  kick.votes.push(player.id);
  return [{ type: "kickVoted", voterId: player.id, targetId: kick.playerId, votes: kick.votes.length, needed: kickVoters(draft, kick.playerId).length }];
}

/**
 * Run after every action: forgets a vote that is out of date (their turn is
 * over, or the game), forgets the votes of players who are out of the game
 * now, and removes the player when every other player still in the game has
 * agreed. Changes `draft`.
 */
export function settleKick(draft: GameState): GameEvent[] {
  const kick = openKickVote(draft);
  if (!kick) {
    draft.kick = null;
    return [];
  }
  const voters = kickVoters(draft, kick.playerId);
  kick.votes = kick.votes.filter((id) => voters.some((p) => p.id === id));
  if (draft.turn.stage.type === "auction" || voters.length === 0 || !voters.every((p) => kick.votes.includes(p.id))) return [];
  draft.kick = null;
  return removePlayer(draft, getPlayer(draft, kick.playerId)!, "kicked");
}
