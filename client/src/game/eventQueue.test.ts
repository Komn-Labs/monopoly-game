import { describe, expect, it } from "vitest";
import {
  BOARD,
  JAIL_INDEX,
  actionTiles,
  applyAction,
  availableActions,
  checkOffer,
  clonePlain,
  createGame,
  emptySide,
  getCurrentPlayer,
  groupTiles,
  isTileActionType,
  minimumBid,
  nextFloat,
  seedRng,
  type GameAction,
  type GameEvent,
  type GameState,
  type TradeSide,
} from "@game/shared";
import { applyEventToView, hopPath, viewDifferences, withPosition } from "./eventQueue.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

const replay = (state: GameState, events: GameEvent[]) => events.reduce(applyEventToView, state);

describe("hopPath", () => {
  it("lists each tile forward, ending on the destination", () => {
    expect(hopPath(5, 3)).toEqual([6, 7, 8]);
  });

  it("wraps past Start", () => {
    expect(hopPath(38, 4)).toEqual([39, 0, 1, 2]);
  });

  it("goes backwards for negative steps, wrapping below 0", () => {
    expect(hopPath(2, -3)).toEqual([1, 0, 39]);
  });

  it("is empty for no steps", () => {
    expect(hopPath(7, 0)).toEqual([]);
  });
});

describe("applyEventToView", () => {
  const game = createGame({ players, seed: "view" });

  it("doesn't change the view it is given", () => {
    const before = JSON.stringify(game);
    applyEventToView(game, { type: "moved", playerId: "a", from: 0, to: 5, steps: 5 });
    applyEventToView(game, { type: "payment", from: "a", to: "b", amount: 10, reason: "rent" });
    expect(JSON.stringify(game)).toBe(before);
  });

  it("moves money between players, the bank and the pot", () => {
    let view = applyEventToView(game, { type: "payment", from: "a", to: "pot", amount: 100, reason: "tax" });
    view = applyEventToView(view, { type: "payment", from: "pot", to: "b", amount: 60, reason: "holidayPot" });
    view = applyEventToView(view, { type: "payment", from: "bank", to: "c", amount: 200, reason: "passedStart" });
    expect(view.players.map((p) => p.cash)).toEqual([1400, 1560, 1700]);
    expect(view.holidayPot).toBe(40);
  });

  it("sends a player on holiday and brings them back when their turn is skipped", () => {
    expect(applyEventToView(game, { type: "wentOnHoliday", playerId: "b", missesNextTurn: false }).players[1]?.onHoliday).toBe(false);
    let view = applyEventToView(game, { type: "wentOnHoliday", playerId: "b", missesNextTurn: true });
    expect(view.players[1]?.onHoliday).toBe(true);
    view = applyEventToView(view, { type: "turnSkipped", playerId: "b" });
    expect(view.players[1]?.onHoliday).toBe(false);
  });

  it("sends a player to jail and lets them out", () => {
    let view = applyEventToView(game, { type: "wentToJail", playerId: "b", reason: "goToJailTile" });
    expect(view.players[1]).toMatchObject({ position: JAIL_INDEX, inJail: true, jailTurns: 0 });
    view = applyEventToView(view, { type: "stayedInJail", playerId: "b", failedRolls: 2 });
    expect(view.players[1]?.jailTurns).toBe(2);
    view = applyEventToView(view, { type: "leftJail", playerId: "b", how: "paidFine" });
    expect(view.players[1]).toMatchObject({ inJail: false, jailTurns: 0 });
  });

  it("records the buyer and the next player's turn", () => {
    let view = applyEventToView(game, { type: "bought", playerId: "c", tileIndex: 1, price: 60 });
    view = applyEventToView(view, { type: "turnStarted", playerId: "c", turnNumber: 4 });
    expect(view.properties[1]?.owner).toBe("c");
    expect(view.currentPlayerIndex).toBe(2);
    expect(view.turn.number).toBe(4);
  });

  it("puts up the new building count", () => {
    let view = applyEventToView(game, { type: "built", playerId: "a", tileIndex: 1, buildings: 4, cost: 50 });
    expect(view.properties[1]?.buildings).toBe(4);
    view = applyEventToView(view, { type: "built", playerId: "a", tileIndex: 1, buildings: 5, cost: 50 });
    expect(view.properties[1]?.buildings).toBe(5);
  });

  it("marks a tile mortgaged and paid off", () => {
    let view = applyEventToView(game, { type: "mortgaged", playerId: "a", tileIndex: 5, amount: 100 });
    expect(view.properties[5]?.mortgaged).toBe(true);
    view = applyEventToView(view, { type: "unmortgaged", playerId: "a", tileIndex: 5, cost: 110 });
    expect(view.properties[5]?.mortgaged).toBe(false);
  });

  it("takes down a sold building", () => {
    let view = applyEventToView(game, { type: "built", playerId: "a", tileIndex: 1, buildings: 5, cost: 50 });
    view = applyEventToView(view, { type: "soldBuilding", playerId: "a", tileIndex: 1, buildings: 4, amount: 25 });
    expect(view.properties[1]?.buildings).toBe(4);
  });
});

describe("withPosition", () => {
  it("moves one player without changing the view it is given", () => {
    const game = createGame({ players, seed: "hop" });
    const view = withPosition(game, "b", 12);
    expect(view.players.map((p) => p.position)).toEqual([0, 12, 0]);
    expect(game.players[1]?.position).toBe(0);
  });
});

describe("trade events in the view", () => {
  const side = (over: Partial<{ cash: number; tiles: number[]; jailCards: number }> = {}) => ({
    cash: 0,
    tiles: [],
    jailCards: 0,
    ...over,
  });

  it("moves tiles and the first jail cards held when a trade is accepted", () => {
    const game = createGame({ players, seed: "trade" });
    game.properties[1] = { owner: "a", buildings: 0, mortgaged: false };
    game.properties[3] = { owner: "b", buildings: 0, mortgaged: true };
    game.players[0]!.jailCards = ["chance", "chest"];
    game.players[1]!.jailCards = ["chance"];
    const view = applyEventToView(game, {
      type: "tradeAccepted",
      from: "a",
      to: "b",
      give: side({ tiles: [1], jailCards: 1 }),
      get: side({ tiles: [3] }),
    });
    expect(view.properties[1]!.owner).toBe("b");
    expect(view.properties[3]).toMatchObject({ owner: "a", mortgaged: true });
    expect(view.players[0]!.jailCards).toHaveLength(1);
    expect(view.players[1]!.jailCards).toHaveLength(2);
  });

  it("leaves the view alone for offers, counters, declines and cancels", () => {
    const game = createGame({ players, seed: "trade" });
    const before = JSON.stringify(game);
    for (const event of [
      { type: "tradeOffered", from: "a", to: "b", give: side({ cash: 5 }), get: side() },
      { type: "tradeCountered", from: "b", to: "a", give: side(), get: side({ cash: 5 }) },
      { type: "tradeDeclined", from: "a", to: "b" },
      { type: "tradeCancelled", from: "a", to: "b" },
    ] as GameEvent[]) {
      expect(JSON.stringify(applyEventToView(game, event))).toBe(before);
    }
  });
});

describe("viewDifferences", () => {
  it("reports what the view got wrong", () => {
    const game = createGame({ players, seed: "diff" });
    const view = applyEventToView(game, { type: "payment", from: "a", to: "bank", amount: 5, reason: "card" });
    expect(viewDifferences(view, game)).toEqual(["Ann cash: view 1495, engine 1500"]);
  });

  it("reports buildings the view is missing", () => {
    const game = createGame({ players, seed: "diff" });
    const truth = clonePlain(game);
    truth.properties[1]!.buildings = 2;
    expect(viewDifferences(game, truth)).toEqual(["buildings on tile 1: view 0, engine 2"]);
  });

  it("reports a mortgage the view is missing", () => {
    const game = createGame({ players, seed: "diff" });
    const truth = clonePlain(game);
    truth.properties[5]!.mortgaged = true;
    expect(viewDifferences(game, truth)).toEqual(["mortgage on tile 5: view false, engine true"]);
  });
});

/** A small offer between the player and someone else (for a counter, the other way round from the open offer). */
function randomTrade(state: GameState, playerId: string, type: "offerTrade" | "counterTrade", random: () => number): GameAction {
  const open = state.turn.stage.type === "trade" ? state.turn.stage.offer : null;
  const others = state.players.filter((p) => p.id !== playerId && !p.bankrupt);
  const to = open ? open.from : others[Math.floor(random() * others.length)]!.id;
  const owned = (id: string) => BOARD.filter((t) => state.properties[t.index]?.owner === id).map((t) => t.index);
  const pick = (id: string): TradeSide => {
    const tiles = owned(id);
    const cash = state.players.find((p) => p.id === id)!.cash;
    return {
      cash: Math.floor(random() * Math.min(cash, 100)),
      tiles: tiles.length > 0 && random() < 0.5 ? [tiles[Math.floor(random() * tiles.length)]!] : [],
      jailCards: 0,
    };
  };
  let give = pick(playerId);
  let get = pick(to);
  // Tiles in a built-on set can't be traded: fall back to cash only.
  if (checkOffer(state, playerId, to, give, get) !== null) {
    give = { cash: 1, tiles: [], jailCards: 0 };
    get = emptySide();
  }
  return type === "offerTrade" ? { type, to, give, get } : { type, give, get };
}

describe("replaying events gives the engine's state", () => {
  // Random games through the real engine: if any rule changes something the
  // screen shows without an event saying so, the replayed view won't match.
  function randomGame(seed: string, state: GameState, actions: number): Set<string> {
    let rng = seedRng(`choices-${seed}`);
    const random = () => {
      const [r, next] = nextFloat(rng);
      rng = next;
      return r;
    };
    const seen = new Set<string>();

    for (let i = 0; i < actions; i++) {
      // Anyone still in the game may act in an auction, and the two players of an
      // open trade offer answer it; otherwise it is the current player.
      const inAuction = state.turn.stage.type === "auction" || state.turn.stage.type === "trade";
      const actors = inAuction ? state.players.filter((p) => availableActions(state, p.id).length > 0) : [getCurrentPlayer(state)];
      const playerId = actors[Math.floor(random() * actors.length)]!.id;
      const options = availableActions(state, playerId);
      expect(options.length).toBeGreaterThan(0);
      const type = options[Math.floor(random() * options.length)]!;
      let action: GameAction;
      if (isTileActionType(type)) {
        const tiles = actionTiles(state, playerId, type);
        action = { type, tileIndex: tiles[Math.floor(random() * tiles.length)]! };
      } else if (type === "bid") {
        const least = minimumBid(state)!;
        const cash = state.players.find((p) => p.id === playerId)!.cash;
        action = { type, amount: least + Math.floor(random() * (Math.min(cash, least + 100) - least + 1)) };
      } else if (type === "offerTrade" || type === "counterTrade") {
        action = randomTrade(state, playerId, type, random);
      } else {
        action = { type } as GameAction;
      }

      const result = applyAction(state, playerId, action);
      if (!result.ok) throw new Error(result.reason);
      for (const event of result.events) seen.add(event.type);

      expect(viewDifferences(replay(state, result.events), result.state)).toEqual([]);
      state = result.state;
    }
    return seen;
  }

  it.each(["one", "two", "three", "four", "five"])("seed %s, 600 actions", (seed) => {
    const state = createGame({ players, seed, settings: { holidayPot: seed === "two" || seed === "four" } });

    const seen = randomGame(seed, state, 600);

    // The games must actually exercise moving, money, buying and jail.
    for (const type of ["moved", "payment", "bought", "wentToJail", "leftJail", "turnStarted", "auctionWon", "tradeOffered", "tradeAccepted"]) {
      expect(seen).toContain(type);
    }
  });

  it("with each player holding a colour set from the start, 600 actions", () => {
    const state = createGame({ players, seed: "sets" });
    (["brown", "orange", "green"] as const).forEach((group, i) => {
      for (const index of groupTiles(group)) {
        state.properties[index] = { owner: players[i]!.id, buildings: 0, mortgaged: false };
      }
    });

    const seen = randomGame("sets", state, 600);

    expect(seen).toContain("built");
    expect(seen).toContain("soldBuilding");
    expect(seen).toContain("mortgaged");
    expect(seen).toContain("unmortgaged");
  });
});
