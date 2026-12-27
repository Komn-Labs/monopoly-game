import { describe, expect, it } from "vitest";
import { applyAction, createGame, tileNamed, type GameAction, type GameState } from "@game/shared";
import { auctionStatus, cannotBid, defaultBidder, initial, nextBidder, quickBids } from "./auctionInfo.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

/** Ann stands on Clayton Row ($70) and has declined it: the auction is open. */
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

    expect(status.tile.index).toBe(tileNamed("Clayton Row"));
    expect(status).toMatchObject({ highBid: 0, leader: null, minimum: 2 });
  });

  it("names the leader and the next minimum after a bid", () => {
    const status = auctionStatus(act(auction(), "b", { type: "bid", amount: 70 }))!;

    expect(status).toMatchObject({ highBid: 70, minimum: 72 });
    expect(status.leader?.name).toBe("Bob");
  });
});

describe("quickBids", () => {
  it("adds each raise to $0 before the first bid", () => {
    expect(quickBids(auction(), "b").map((b) => [b.label, b.amount, b.reason])).toEqual([
      ["+$2", 2, null],
      ["+$10", 10, null],
      ["+$100", 100, null],
    ]);
  });

  it("adds each raise to the highest bid", () => {
    const state = act(auction(), "b", { type: "bid", amount: 70 });

    expect(quickBids(state, "c").map((b) => b.amount)).toEqual([72, 80, 170]);
  });

  it("gives the engine's reason for a bid beyond the player's cash", () => {
    const state = auction();
    state.players[1]!.cash = 40;
    const bids = quickBids(state, "b");

    expect(bids[0]!.reason).toBeNull();
    expect(bids[1]!.reason).toBeNull();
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

describe("cannotBid", () => {
  it("is null for a player who can bid", () => {
    expect(cannotBid(auction(), "b")).toBeNull();
  });

  it("gives the engine's words for the leader", () => {
    expect(cannotBid(act(auction(), "b", { type: "bid", amount: 70 }), "b")).toBe("You already have the highest bid");
  });

  it("gives the engine's reason when a player can't afford the least bid", () => {
    const state = auction();
    state.players[2]!.cash = 1;

    expect(cannotBid(state, "c")).toBe("You have $1 and can't bid $2");
  });
});

describe("defaultBidder", () => {
  it("is the next player after the one whose turn it is, before the first bid", () => {
    expect(defaultBidder(auction())).toBe("b");
  });

  it("is the next player after the leader, going round the table", () => {
    const state = act(auction(), "c", { type: "bid", amount: 20 });

    expect(defaultBidder(state)).toBe("a");
  });

  it("skips players who can't bid", () => {
    const state = auction();
    state.players[1]!.cash = 0;

    expect(defaultBidder(state)).toBe("c");
  });

  it("skips bankrupt players", () => {
    const state = auction();
    state.players[1]!.bankrupt = true;

    expect(defaultBidder(state)).toBe("c");
  });

  it("is null when nobody can bid, or there is no auction", () => {
    const state = auction();
    for (const p of state.players) p.cash = 0;

    expect(defaultBidder(state)).toBeNull();
    expect(defaultBidder(createGame({ players, seed: "none" }))).toBeNull();
  });
});

describe("nextBidder", () => {
  it("goes round the table from the given player", () => {
    const state = auction();

    expect(nextBidder(state, "a")).toBe("b");
    expect(nextBidder(state, "b")).toBe("c");
    expect(nextBidder(state, "c")).toBe("a");
  });

  it("skips the leader, who can't bid against themselves", () => {
    const state = act(auction(), "b", { type: "bid", amount: 20 });

    expect(nextBidder(state, "a")).toBe("c");
    expect(nextBidder(state, "c")).toBe("a");
  });

  it("is the player themselves when nobody else can bid, and null when nobody can", () => {
    const state = auction();
    state.players[1]!.cash = 0;
    state.players[2]!.cash = 0;
    expect(nextBidder(state, "a")).toBe("a");

    state.players[0]!.cash = 0;
    expect(nextBidder(state, "a")).toBeNull();
  });
});

describe("initial", () => {
  it("shortens a name for a round token", () => {
    expect(initial("Ann")).toBe("A");
    expect(initial("Mixed Tom")).toBe("MT");
    expect(initial("Player 2")).toBe("P2");
    expect(initial("Player 12")).toBe("P12");
    expect(initial("  zoe  ")).toBe("Z");
    expect(initial("Big Bad Wolf")).toBe("BB");
    expect(initial("")).toBe("?");
  });
});
