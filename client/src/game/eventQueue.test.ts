import { describe, expect, it } from "vitest";
import {
  BOARD,
  JAIL_INDEX,
  actionOffers,
  actionRejection,
  actionTiles,
  applyAction,
  availableActions,
  checkOffer,
  findOffer,
  clonePlain,
  createGame,
  emptySide,
  getCurrentPlayer,
  groupTiles,
  isOfferActionType,
  isTileActionType,
  minimumBid,
  nextFloat,
  seedRng,
  SERVER_ID,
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
      offerId: 1,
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

  it("keeps the waiting offers as they are sent, answered and cancelled", () => {
    const game = createGame({ players, seed: "trade" });
    const sent = { from: "a", to: "b", give: side({ cash: 5 }), get: side() };
    const reply = { from: "b", to: "a", give: side(), get: side({ cash: 5 }) };
    const events: GameEvent[] = [
      { type: "tradeOffered", offerId: 1, ...sent },
      { type: "tradeOffered", offerId: 2, ...sent },
      { type: "tradeCountered", offerId: 3, replaces: 1, ...reply },
    ];
    let view = events.reduce(applyEventToView, game);
    expect(view.offers).toEqual([
      { id: 2, ...sent },
      { id: 3, ...reply },
    ]);
    expect(view.nextOfferId).toBe(4);
    expect(game.offers).toEqual([]);

    view = applyEventToView(view, { type: "tradeDeclined", offerId: 2, from: "a", to: "b" });
    expect(view.offers.map((o) => o.id)).toEqual([3]);
    view = applyEventToView(view, { type: "tradeCancelled", offerId: 3, from: "b", to: "a" });
    expect(view.offers).toEqual([]);
    expect(viewDifferences(view, game)).toEqual([]);
  });
});

describe("debts in the view", () => {
  const game = createGame({ players, seed: "debts" });
  const owed: GameEvent = { type: "debtOwed", from: "a", to: "b", amount: 30, reason: "card" };

  it("adds a debt, and a payment of it takes it off bit by bit", () => {
    const owing = applyEventToView(game, owed);
    expect(owing.debts).toEqual([{ from: "a", to: "b", amount: 30, reason: "card" }]);

    const pay = (view: GameState, amount: number) =>
      applyEventToView(view, { type: "payment", from: "a", to: "b", amount, reason: "card", debt: true });
    expect(pay(owing, 10).debts).toMatchObject([{ amount: 20 }]);
    expect(pay(pay(owing, 10), 20).debts).toEqual([]);
    expect(owing.debts).toMatchObject([{ amount: 30 }]);
  });

  it("leaves debts alone for any other payment", () => {
    const owing = applyEventToView(game, owed);
    const view = applyEventToView(owing, { type: "payment", from: "a", to: "b", amount: 5, reason: "card" });
    expect(view.debts).toEqual(owing.debts);
  });

  it("reports a debt the view is missing", () => {
    const truth = applyEventToView(game, owed);
    expect(viewDifferences(game, truth)).toHaveLength(1);
  });
});

describe("bankruptcy in the view", () => {
  const game = createGame({ players, seed: "bankrupt" });
  game.properties[1] = { owner: "a", buildings: 0, mortgaged: true };
  game.players[0]!.jailCards = ["chance"];
  game.debts = [
    { from: "a", to: "b", amount: 30, reason: "card" },
    { from: "b", to: "a", amount: 5, reason: "card" },
  ];

  it("hands the tiles to the creditor, mortgage and all, and drops the debts", () => {
    const view = applyEventToView(game, { type: "wentBankrupt", playerId: "a", creditorId: "b", tiles: [1] });

    expect(view.players[0]).toMatchObject({ bankrupt: true, jailCards: [] });
    expect(view.properties[1]).toEqual({ owner: "b", buildings: 0, mortgaged: true });
    expect(view.debts).toEqual([]);
  });

  it("remembers who went out, and shows the winner", () => {
    const two = createGame({ players: players.slice(0, 2), seed: "over" });
    const result = applyAction(two, two.players[0]!.id, { type: "declareBankruptcy" });
    if (!result.ok) throw new Error(result.reason);

    const view = result.events.reduce(applyEventToView, two);

    expect(view).toMatchObject({ status: "finished", winnerId: two.players[1]!.id, currentPlayerIndex: 1 });
    expect(view.outOrder).toEqual([two.players[0]!.id]);
    expect(viewDifferences(view, result.state)).toEqual([]);
    expect(viewDifferences(two, result.state)).toContain("status: view playing, engine finished");
  });

  it("takes out a player the server removed, as the engine does", () => {
    const owned = clonePlain(game);
    owned.properties[1]!.owner = "a";
    owned.properties[1]!.buildings = 2;
    const result = applyAction(owned, SERVER_ID, { type: "removePlayer", playerId: "a", reason: "idle" });
    if (!result.ok) throw new Error(result.reason);
    const view = result.events.reduce(applyEventToView, owned);

    expect(view.players[0]).toMatchObject({ bankrupt: true, removed: "idle" });
    expect(view.properties[1]).toEqual({ owner: null, buildings: 0, mortgaged: false });
    expect(viewDifferences(view, result.state)).toEqual([]);
  });

  it("follows a vote to kick, and a kick, as the engine does", () => {
    const opened = applyAction(game, SERVER_ID, { type: "openKick", playerId: "a" });
    if (!opened.ok) throw new Error(opened.reason);
    const view = opened.events.reduce(applyEventToView, game);
    expect(view.kick).toEqual({ playerId: "a", turn: 1, votes: [] });
    expect(viewDifferences(view, opened.state)).toEqual([]);

    const first = applyAction(opened.state, "b", { type: "voteKick" });
    if (!first.ok) throw new Error(first.reason);
    expect(replay(view, first.events).kick?.votes).toEqual(["b"]);
    const kicked = applyAction(first.state, "c", { type: "voteKick" });
    if (!kicked.ok) throw new Error(kicked.reason);
    const after = replay(replay(view, first.events), kicked.events);
    expect(after.players[0]).toMatchObject({ bankrupt: true, removed: "kicked" });
    expect(after.kick).toBeNull();
    expect(viewDifferences(after, kicked.state)).toEqual([]);
  });

  it("stops counting the vote of a player who leaves, and ends the vote on one who is removed", () => {
    const opened = applyAction(game, SERVER_ID, { type: "openKick", playerId: "a" });
    if (!opened.ok) throw new Error(opened.reason);
    const voted = applyAction(opened.state, "b", { type: "voteKick" });
    if (!voted.ok) throw new Error(voted.reason);
    const view = replay(game, [...opened.events, ...voted.events]);
    expect(view.kick?.votes).toEqual(["b"]);

    const left = applyAction(voted.state, SERVER_ID, { type: "removePlayer", playerId: "b", reason: "left" });
    if (!left.ok) throw new Error(left.reason);
    const after = replay(view, left.events);
    expect(after.kick?.votes).toEqual([]);
    expect(viewDifferences(after, left.state)).toEqual([]);

    const gone = applyAction(voted.state, SERVER_ID, { type: "removePlayer", playerId: "a", reason: "idle" });
    if (!gone.ok) throw new Error(gone.reason);
    expect(replay(view, gone.events).kick).toBeNull();
  });

  it("clears the tiles that go back to the bank", () => {
    const view = applyEventToView(game, { type: "wentBankrupt", playerId: "a", creditorId: null, tiles: [1] });

    expect(view.properties[1]).toEqual({ owner: null, buildings: 0, mortgaged: false });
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

/** A small offer from the player to `to`. */
function randomTrade(state: GameState, playerId: string, to: string, random: () => number): { give: TradeSide; get: TradeSide } {
  const owned = (id: string) => BOARD.filter((t) => state.properties[t.index]?.owner === id).map((t) => t.index);
  const pick = (id: string): TradeSide => {
    const tiles = owned(id);
    const cash = state.players.find((p) => p.id === id)!.cash;
    return {
      cash: Math.max(0, Math.floor(random() * Math.min(cash, 100))),
      tiles: tiles.length > 0 && random() < 0.5 ? [tiles[Math.floor(random() * tiles.length)]!] : [],
      jailCards: 0,
    };
  };
  let give = pick(playerId);
  let get = pick(to);
  // Tiles in a built-on set can't be traded: fall back to $1 one way or the other.
  if (checkOffer(state, playerId, to, give, get) !== null) {
    const dollar: TradeSide = { cash: 1, tiles: [], jailCards: 0 };
    const fallbacks = [
      { give: dollar, get: emptySide() },
      { give: emptySide(), get: dollar },
    ];
    ({ give, get } = fallbacks.find((f) => checkOffer(state, playerId, to, f.give, f.get) === null) ?? fallbacks[0]!);
  }
  return { give, get };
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
      // Anyone still in the game may act in an auction, and the players of waiting
      // offers may answer them at any time; otherwise it is the current player.
      const anyone = state.turn.stage.type === "auction" || (state.offers.length > 0 && random() < 0.3);
      const actors = anyone ? state.players.filter((p) => availableActions(state, p.id).length > 0) : [getCurrentPlayer(state)];
      const playerId = actors[Math.floor(random() * actors.length)]!.id;
      // Bankruptcy only when nothing else is left, or now and then, so the games go on.
      const all = availableActions(state, playerId);
      const rest = all.filter((t) => t !== "declareBankruptcy");
      const options = rest.length > 0 && random() >= 0.001 ? rest : all;
      if (state.status === "finished") break;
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
      } else if (type === "offerTrade") {
        const others = state.players.filter((p) => p.id !== playerId && !p.bankrupt);
        const to = others[Math.floor(random() * others.length)]!.id;
        action = { type, to, ...randomTrade(state, playerId, to, random) };
      } else if (isOfferActionType(type)) {
        const ids = actionOffers(state, playerId, type);
        const offerId = ids[Math.floor(random() * ids.length)]!;
        action =
          type === "counterTrade"
            ? { type, offerId, ...randomTrade(state, playerId, findOffer(state, offerId)!.from, random) }
            : { type, offerId };
      } else {
        action = { type } as GameAction;
      }

      // Two players with nothing to trade (say, both broke) can't make any offer: try something else.
      if ((action.type === "offerTrade" || action.type === "counterTrade") && actionRejection(state, playerId, action)) continue;

      const result = applyAction(state, playerId, action);
      if (!result.ok) throw new Error(result.reason);
      for (const event of result.events) seen.add(event.type);

      expect(viewDifferences(replay(state, result.events), result.state)).toEqual([]);
      state = result.state;
    }
    return seen;
  }

  const seenInSeeds = new Set<string>();

  it.each(["one", "two", "three", "four", "five"])("seed %s, 600 actions", (seed) => {
    const state = createGame({ players, seed, settings: { holidayPot: seed === "two" || seed === "four" } });

    for (const type of randomGame(seed, state, 600)) seenInSeeds.add(type);
  });

  // Together, not each: whether one game sends someone to jail depends on its dice.
  it("the seeded games together exercise moving, money, buying, jail and trades", () => {
    for (const type of ["moved", "payment", "bought", "wentToJail", "leftJail", "turnStarted", "auctionWon", "tradeOffered", "tradeAccepted", "tradeCancelled"]) {
      expect(seenInSeeds).toContain(type);
    }
  });

  it("with players who can't pay, 600 actions", () => {
    const state = createGame({ players, seed: "broke", settings: { startingCash: 5 } });

    const seen = randomGame("broke", state, 600);

    expect(seen).toContain("debtOwed");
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
