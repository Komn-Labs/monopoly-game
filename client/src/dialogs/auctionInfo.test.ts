import { describe, expect, it } from "vitest";
import { applyAction, createGame, type GameAction, type GameState } from "@game/shared";
import { auctionStatus, bidderNote, quickBids } from "./auctionInfo.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

/** Ann stands on Clayton Row ($60) and has declined it: the auction is open. */
function auction(): GameState {
  const game = createGame({ players, seed: "auction-screen" });
  game.players[0]!.position = 3;
  game.turn.stage = { type: "awaitingBuyDecision", tileIndex: 3 };
  return act(game, "a", { type: "decline" });
}

function act(state: GameState, playerId: string, action: GameAction): GameState {
  const result = applyAction(state, playerId, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe("auctionStatus", () => {
  it("is null when nothing is for auction", () => {
    expect(auctionStatus(createGame({ players, seed: "none" }))).toBeNull();
  });

  it("tells the tile, the minimum and that nobody leads before the first bid", () => {
    const status = auctionStatus(auction())!;

    expect(status.tile.name).toBe("Clayton Row");
    expect(status).toMatchObject({ highBid: 0, leader: null, minimum: 10 });
  });

  it("names the leader and the next minimum after a bid", () => {
    const status = auctionStatus(act(auction(), "b", { type: "bid", amount: 70 }))!;

    expect(status).toMatchObject({ highBid: 70, minimum: 80 });
    expect(status.leader?.name).toBe("Bob");
  });
});

describe("quickBids", () => {
  it("adds each raise to $0 before the first bid", () => {
    expect(quickBids(auction(), "b").map((b) => [b.label, b.amount, b.reason])).toEqual([
      ["+$10", 10, null],
      ["+$50", 50, null],
      ["+$100", 100, null],
    ]);
  });

  it("adds each raise to the highest bid", () => {
    const state = act(auction(), "b", { type: "bid", amount: 70 });

    expect(quickBids(state, "c").map((b) => b.amount)).toEqual([80, 120, 170]);
  });

  it("gives the engine's reason for a bid beyond the player's cash", () => {
    const state = auction();
    state.players[1]!.cash = 40;
    const bids = quickBids(state, "b");

    expect(bids[0]!.reason).toBeNull();
    expect(bids[1]!.reason).toBe("You have $40 and can't bid $50");
    expect(bids[2]!.reason).toBe("You have $40 and can't bid $100");
  });

  it("turns every button off for the leader", () => {
    const state = act(auction(), "b", { type: "bid", amount: 70 });

    expect(quickBids(state, "b").every((b) => b.reason === "You already have the highest bid")).toBe(true);
  });

  it("is empty when there is no auction", () => {
    expect(quickBids(createGame({ players, seed: "none" }), "a")).toEqual([]);
  });
});

describe("bidderNote", () => {
  it("is empty for a player who can bid", () => {
    expect(bidderNote(auction(), "b")).toBeNull();
  });

  it("marks the leader", () => {
    expect(bidderNote(act(auction(), "b", { type: "bid", amount: 70 }), "b")).toBe("Highest bid");
  });

  it("gives the engine's reason when a player can't afford the least bid", () => {
    const state = auction();
    state.players[2]!.cash = 5;

    expect(bidderNote(state, "c")).toBe("You have $5 and can't bid $10");
  });

  it("is quiet for a player who can afford a bid but not the biggest buttons", () => {
    const state = auction();
    state.players[1]!.cash = 40;

    expect(bidderNote(state, "b")).toBeNull();
  });
});
