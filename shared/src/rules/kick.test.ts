/**
 * Online, the others vote to kick a player who isn't playing (SPEC.md Part 2,
 * C2): the server opens the vote, every other player still in the game must
 * agree, and the player is removed.
 */
import { describe, expect, it } from "vitest";
import type { GameAction } from "../actions.js";
import { actionRejection, applyAction, availableActions } from "../applyAction.js";
import { tileNamed } from "../board.js";
import { atStage, deepFreeze, newGame } from "../testUtils.js";
import { SERVER_ID, type GameState } from "../types.js";
import { kickVoters, openKickVote } from "./kick.js";

const open = (playerId = "p1"): GameAction => ({ type: "openKick", playerId });
const vote: GameAction = { type: "voteKick" };

function ok(state: GameState, playerId: string, action: GameAction) {
  const result = applyAction(state, playerId, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

/** A game of `count` players where the server has opened the vote against p1 (whose turn it is). */
function opened(count = 3): GameState {
  return ok(deepFreeze(newGame(count)), SERVER_ID, open()).state;
}

describe("opening the vote", () => {
  it("is for the server only", () => {
    const state = newGame(3);
    expect(actionRejection(state, "p2", open())).toEqual({ code: "notAllowed", reason: "Only the server can open a vote to kick a player" });
    expect(availableActions(state, "p1")).not.toContain("openKick");
    expect(actionRejection(state, SERVER_ID, open())).toBeNull();
  });

  it("is about the player whose turn it is, once", () => {
    const state = newGame(3);
    expect(actionRejection(state, SERVER_ID, open("p2"))?.reason).toBe("It isn't Player 2's turn");
    expect(actionRejection(state, SERVER_ID, open("nobody"))?.reason).toBe("That player is not in this game");
    const { state: after, events } = ok(state, SERVER_ID, open());
    expect(events).toEqual([{ type: "kickOpened", playerId: "p1" }]);
    expect(after.kick).toEqual({ playerId: "p1", turn: 1, votes: [] });
    expect(actionRejection(after, SERVER_ID, open())?.reason).toBe("The vote is already open");
  });

  it("isn't opened in an auction, which waits for nobody in particular", () => {
    const state = atStage(newGame(3), { type: "auction", tileIndex: tileNamed("Mudbrook"), highBid: 0, highBidderId: null });
    expect(actionRejection(state, SERVER_ID, open())).not.toBeNull();
  });
});

describe("voting to kick", () => {
  it("is open to the other players only once the vote is open", () => {
    const state = newGame(3);
    expect(actionRejection(state, "p2", vote)?.reason).toBe("There is no vote to kick anyone");
    expect(availableActions(state, "p2")).not.toContain("voteKick");
    const after = opened();
    expect(availableActions(after, "p2")).toContain("voteKick");
    expect(availableActions(after, "p3")).toContain("voteKick");
  });

  it("can't be cast by the player voted on, or twice", () => {
    const state = opened(4);
    expect(actionRejection(state, "p1", vote)?.reason).toBe("You can't vote on your own kick");
    const voted = ok(state, "p2", vote).state;
    expect(actionRejection(voted, "p2", vote)?.reason).toBe("You have already voted");
  });

  it("counts the votes, and removes nobody until every other player has agreed", () => {
    const state = opened(4);
    const first = ok(state, "p2", vote);
    expect(first.events).toEqual([{ type: "kickVoted", voterId: "p2", targetId: "p1", votes: 1, needed: 3 }]);
    const second = ok(first.state, "p3", vote);
    expect(second.events).toEqual([{ type: "kickVoted", voterId: "p3", targetId: "p1", votes: 2, needed: 3 }]);
    expect(second.state.players[0]!.bankrupt).toBe(false);
    expect(second.state.kick?.votes).toEqual(["p2", "p3"]);
  });

  it("removes the player when the last of the others agrees, and passes the turn", () => {
    let state = opened(3);
    state = ok(state, "p2", vote).state;
    const { state: after, events } = ok(state, "p3", vote);
    expect(events.map((e) => e.type)).toEqual(["kickVoted", "payment", "playerRemoved", "turnStarted"]);
    expect(events).toContainEqual({ type: "playerRemoved", playerId: "p1", reason: "kicked", tiles: [] });
    expect(after.players[0]).toMatchObject({ bankrupt: true, removed: "kicked" });
    expect(after.players[after.currentPlayerIndex]!.id).toBe("p2");
    expect(after.kick).toBeNull();
  });

  it("with two players, the other one's vote kicks and wins", () => {
    const { state, events } = ok(opened(2), "p2", vote);
    expect(state.status).toBe("finished");
    expect(state.winnerId).toBe("p2");
    expect(events.map((e) => e.type)).toEqual(["kickVoted", "payment", "playerRemoved", "gameOver"]);
  });

  it("a vote that isn't unanimous removes nobody: the player's own move closes it", () => {
    let state = opened(4);
    state = ok(state, "p2", vote).state;
    state = ok(state, "p3", vote).state;
    const rolled = ok(state, "p1", { type: "roll" });
    const after = rolled.state;
    expect(rolled.events).toContainEqual({ type: "kickClosed", playerId: "p1" });
    expect(after.kick).toBeNull();
    expect(after.players[0]!.bankrupt).toBe(false);
    expect(actionRejection(after, "p4", vote)?.reason).toBe("There is no vote to kick anyone");
  });

  it("ends with the turn, so the next player starts clean", () => {
    let state = ok(opened(3), "p2", vote).state;
    state = ok(state, "p1", { type: "roll" }).state;
    expect(state.kick).toBeNull();
    expect(openKickVote(state)).toBeNull();
  });

  it("forgets the vote of a player who goes out of the game, and kicks if the rest have agreed", () => {
    let state = opened(4);
    state = ok(state, "p2", vote).state;
    state = ok(state, "p3", vote).state;
    // p4 is the last one needed: if p4 leaves, p2 and p3 are everyone else.
    state = ok(state, SERVER_ID, { type: "removePlayer", playerId: "p4", reason: "left" }).state;
    expect(state.players[0]).toMatchObject({ bankrupt: true, removed: "kicked" });
    expect(state.kick).toBeNull();
  });

  it("doesn't count a vote from a player who has since gone", () => {
    let state = opened(4);
    state = ok(state, "p2", vote).state;
    state = ok(state, SERVER_ID, { type: "removePlayer", playerId: "p2", reason: "left" }).state;
    expect(state.kick?.votes).toEqual([]);
    expect(kickVoters(state, "p1").map((p) => p.id)).toEqual(["p3", "p4"]);
  });

  it("can't be cast by someone out of the game", () => {
    let state = opened(4);
    state = ok(state, SERVER_ID, { type: "removePlayer", playerId: "p4", reason: "left" }).state;
    expect(actionRejection(state, "p4", vote)?.code).toBe("bankrupt");
  });

  it("is refused in an auction", () => {
    const state = atStage(opened(3), { type: "auction", tileIndex: tileNamed("Mudbrook"), highBid: 0, highBidderId: null });
    expect(actionRejection(state, "p2", vote)).not.toBeNull();
  });
});
