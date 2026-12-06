import { describe, expect, it } from "vitest";
import {
  BOARD,
  actionRejection,
  actionTiles,
  applyAction,
  availableActions,
  groupTiles,
  mortgageValue,
  unmortgageCost,
  type GameAction,
  type GameState,
  type OwnableTile,
} from "../index.js";
import { atStage, deepFreeze, giveSet, newGame, play, withRolls, actionsExceptTrade } from "../testUtils.js";

const MUDBROOK = 1; // $60
const CLAYTON_ROW = 3; // $60, reached from Start with a roll of [1, 2]
const NORTH_STATION = 5; // $200, reached from Start with a roll of [2, 3]
const POWER_COMPANY = 12; // $150
const START = 0;
const BROWN = groupTiles("brown");

const tile = (index: number) => BOARD[index] as OwnableTile;
const mortgage = (tileIndex: number): GameAction => ({ type: "mortgage", tileIndex });
const unmortgage = (tileIndex: number): GameAction => ({ type: "unmortgage", tileIndex });

/** p1's turn, done moving, owning the brown set, North Station and Power Company. */
function owning(setup?: (game: GameState) => void): GameState {
  const game = atStage(newGame(3), { type: "awaitingEndTurn" });
  giveSet(game, "p1", [...BROWN, NORTH_STATION, POWER_COMPANY]);
  setup?.(game);
  return game;
}

const rejection = (state: GameState, action: GameAction, playerId = "p1") => actionRejection(state, playerId, action);

describe("mortgage and unmortgage amounts", () => {
  it("pay out half the price, rounded down", () => {
    expect(mortgageValue(tile(MUDBROOK))).toBe(30);
    expect(mortgageValue(tile(NORTH_STATION))).toBe(100);
  });

  it("cost 55% of the price to pay off, rounded up", () => {
    expect(unmortgageCost(tile(MUDBROOK))).toBe(33);
    expect(unmortgageCost(tile(POWER_COMPANY))).toBe(83); // 82.5
    expect(unmortgageCost(tile(groupTiles("darkBlue")[0]!))).toBe(193); // $350 → 192.5
  });

  it("always cost more to pay off than they paid out", () => {
    for (const t of BOARD) {
      if (t.type === "property" || t.type === "station" || t.type === "utility") {
        expect(unmortgageCost(t)).toBeGreaterThan(mortgageValue(t));
      }
    }
  });
});

describe("mortgaging", () => {
  it("pays half the price and marks the tile mortgaged", () => {
    const { state, events } = play(owning(), mortgage(MUDBROOK));

    expect(state.players[0]!.cash).toBe(1500 + 30);
    expect(state.properties[MUDBROOK]).toEqual({ owner: "p1", buildings: 0, mortgaged: true });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events).toEqual([
      { type: "mortgaged", playerId: "p1", tileIndex: MUDBROOK, amount: 30 },
      { type: "payment", from: "bank", to: "p1", amount: 30, reason: "mortgage", tileIndex: MUDBROOK },
    ]);
  });

  it("works for stations and utilities, and without the whole set", () => {
    const state = owning((g) => (g.properties[CLAYTON_ROW]!.owner = "p2"));

    const after = play(state, mortgage(NORTH_STATION), mortgage(POWER_COMPANY), mortgage(MUDBROOK)).state;

    expect(after.players[0]!.cash).toBe(1500 + 100 + 75 + 30);
  });

  it("is allowed with any cash, even below $0, since it raises money", () => {
    const state = play(owning((g) => (g.players[0]!.cash = -50)), mortgage(NORTH_STATION)).state;

    expect(state.players[0]!.cash).toBe(50);
  });

  it("is allowed before rolling, in jail too, and after moving", () => {
    const beforeRoll = owning((g) => (g.turn.stage = { type: "awaitingRoll" }));
    const inJail = owning((g) => {
      g.turn.stage = { type: "awaitingRoll" };
      g.players[0]!.inJail = true;
    });

    expect(rejection(beforeRoll, mortgage(MUDBROOK))).toBeNull();
    expect(rejection(inJail, mortgage(MUDBROOK))).toBeNull();
    expect(rejection(owning(), mortgage(MUDBROOK))).toBeNull();
  });

  it("doesn't change the state it was given", () => {
    const game = deepFreeze(owning());

    expect(() => applyAction(game, "p1", mortgage(MUDBROOK))).not.toThrow();
    expect(game.properties[MUDBROOK]!.mortgaged).toBe(false);
  });

  it("stops rent on the tile", () => {
    const game = withRolls(owning(), [1, 2]);
    const mortgaged = play(game, mortgage(CLAYTON_ROW), "endTurn").state;

    const { state, events } = play(mortgaged, "roll");

    expect(state.players[1]!.cash).toBe(1500);
    expect(events).toContainEqual({
      type: "rentWaived",
      playerId: "p2",
      ownerId: "p1",
      tileIndex: CLAYTON_ROW,
      reason: "mortgaged",
    });
  });

  it("keeps double rent on the rest of a whole set", () => {
    const game = withRolls(owning(), [1, 2]);
    const mortgaged = play(game, mortgage(MUDBROOK), "endTurn").state;

    const { events } = play(mortgaged, "roll");

    expect(events).toContainEqual({
      type: "payment",
      from: "p2",
      to: "p1",
      amount: 8, // Clayton Row's $4, doubled for the whole set although Mudbrook is mortgaged
      reason: "rent",
      tileIndex: CLAYTON_ROW,
    });
  });

  it("stops building on the set until paid off", () => {
    const mortgaged = play(owning(), mortgage(MUDBROOK)).state;

    expect(rejection(mortgaged, { type: "build", tileIndex: CLAYTON_ROW })?.reason).toBe(
      "You can't build on Clayton Row while Mudbrook is mortgaged",
    );
    const paidOff = play(mortgaged, unmortgage(MUDBROOK)).state;
    expect(rejection(paidOff, { type: "build", tileIndex: CLAYTON_ROW })).toBeNull();
  });
});

describe("mortgaging is rejected", () => {
  it("while any tile in the colour set has buildings", () => {
    const state = owning((g) => {
      g.properties[MUDBROOK]!.buildings = 1;
      g.properties[CLAYTON_ROW]!.buildings = 1;
    });

    expect(rejection(state, mortgage(MUDBROOK))).toEqual({
      code: "notAllowed",
      reason: "Sell the houses on Mudbrook and Clayton Row first: a set with buildings can't be mortgaged",
    });
    expect(actionTiles(state, "p1", "mortgage")).toEqual([NORTH_STATION, POWER_COMPANY]);
  });

  it("names only the tiles that still have buildings", () => {
    const state = owning((g) => (g.properties[CLAYTON_ROW]!.buildings = 1));

    expect(rejection(state, mortgage(MUDBROOK))?.reason).toBe(
      "Sell the houses on Clayton Row first: a set with buildings can't be mortgaged",
    );
  });

  it("on a tile that is already mortgaged", () => {
    const state = owning((g) => (g.properties[MUDBROOK]!.mortgaged = true));

    expect(rejection(state, mortgage(MUDBROOK))?.reason).toBe("Mudbrook is already mortgaged");
  });

  it("on someone else's tile", () => {
    const state = owning((g) => (g.properties[CLAYTON_ROW]!.owner = "p2"));

    expect(rejection(state, mortgage(CLAYTON_ROW))?.reason).toBe("You don't own Clayton Row");
  });

  it("on tiles nobody can own", () => {
    expect(rejection(owning(), mortgage(START))?.reason).toBe(
      "Start can't be mortgaged: only properties, stations and utilities can",
    );
  });

  it("while a buy decision is open, or on another player's turn", () => {
    const buying = owning((g) => (g.turn.stage = { type: "awaitingBuyDecision", tileIndex: 11 }));
    const notYours = owning((g) => (g.currentPlayerIndex = 1));

    expect(rejection(buying, mortgage(MUDBROOK))?.code).toBe("wrongStage");
    expect(rejection(notYours, mortgage(MUDBROOK))?.code).toBe("notYourTurn");
  });
});

describe("unmortgaging", () => {
  const mortgagedTiles = (setup?: (game: GameState) => void) =>
    owning((g) => {
      g.properties[MUDBROOK]!.mortgaged = true;
      g.properties[NORTH_STATION]!.mortgaged = true;
      setup?.(g);
    });

  it("costs 55% of the price and lifts the mortgage", () => {
    const { state, events } = play(mortgagedTiles(), unmortgage(NORTH_STATION));

    expect(state.players[0]!.cash).toBe(1500 - 110);
    expect(state.properties[NORTH_STATION]!.mortgaged).toBe(false);
    expect(events).toEqual([
      { type: "unmortgaged", playerId: "p1", tileIndex: NORTH_STATION, cost: 110 },
      { type: "payment", from: "p1", to: "bank", amount: 110, reason: "unmortgage", tileIndex: NORTH_STATION },
    ]);
  });

  it("costs more than the mortgage paid: a round trip loses 10% of the price", () => {
    const { state } = play(owning(), mortgage(MUDBROOK), unmortgage(MUDBROOK));

    expect(state.players[0]!.cash).toBe(1500 + 30 - 33);
    expect(state.properties[MUDBROOK]!.mortgaged).toBe(false);
  });

  it("needs the cash", () => {
    const state = mortgagedTiles((g) => (g.players[0]!.cash = 109));

    expect(rejection(state, unmortgage(NORTH_STATION))?.reason).toBe(
      "You need $110 to unmortgage North Station and you have $109",
    );
    expect(actionTiles(state, "p1", "unmortgage")).toEqual([MUDBROOK]);
  });

  it("is rejected on a tile that isn't mortgaged, or isn't yours", () => {
    const state = mortgagedTiles((g) => {
      g.properties[groupTiles("pink")[0]!] = { owner: "p2", buildings: 0, mortgaged: true };
    });

    expect(rejection(state, unmortgage(CLAYTON_ROW))?.reason).toBe("Clayton Row isn't mortgaged");
    expect(rejection(state, unmortgage(groupTiles("pink")[0]!))?.reason).toBe("You don't own Rosewood");
  });

  it("brings the rent back", () => {
    const game = withRolls(mortgagedTiles(), [2, 3]);
    const paidOff = play(game, unmortgage(NORTH_STATION), "endTurn").state;

    const { events } = play(paidOff, "roll");

    expect(events).toContainEqual({
      type: "payment",
      from: "p2",
      to: "p1",
      amount: 25,
      reason: "rent",
      tileIndex: NORTH_STATION,
    });
  });
});

describe("available mortgage actions", () => {
  it("offer mortgaging any owned tile without buildings, and unmortgaging mortgaged ones", () => {
    const state = owning((g) => (g.properties[NORTH_STATION]!.mortgaged = true));

    expect(actionsExceptTrade(state, "p1")).toEqual(["endTurn", "build", "mortgage", "unmortgage"]);
    expect(actionTiles(state, "p1", "mortgage")).toEqual([...BROWN, POWER_COMPANY]);
    expect(actionTiles(state, "p1", "unmortgage")).toEqual([NORTH_STATION]);
    expect(availableActions(state, "p2")).toEqual([]);
  });

  it("offer nothing to a player with no tiles", () => {
    expect(actionsExceptTrade(atStage(newGame(3), { type: "awaitingEndTurn" }), "p1")).toEqual(["endTurn"]);
  });
});
