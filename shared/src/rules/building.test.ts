import { describe, expect, it } from "vitest";
import {
  BOARD,
  HOTEL,
  actionRejection,
  actionTiles,
  applyAction,
  availableActions,
  groupTiles,
  type GameAction,
  type GameState,
  type PropertyTile,
} from "../index.js";
import { atStage, deepFreeze, giveSet, newGame, play, withRolls } from "../testUtils.js";

// Brown: two tiles, $50 a house. Light blue: three tiles, $50 a house.
const MUDBROOK = 1;
const CLAYTON_ROW = 3; // reached from Start with a roll of [1, 2]
const SEABREEZE = 6;
const CORAL_BAY = 8;
const LAGOON_STREET = 9;
const NORTH_STATION = 5;
const START = 0;

const BROWN = groupTiles("brown");
const LIGHT_BLUE = groupTiles("lightBlue");
const tile = (index: number) => BOARD[index] as PropertyTile;
const build = (tileIndex: number): GameAction => ({ type: "build", tileIndex });

/** p1's turn, done moving, owning the whole brown and light blue sets. */
function withSets(setup?: (game: GameState) => void): GameState {
  const game = atStage(newGame(3), { type: "awaitingEndTurn" });
  giveSet(game, "p1", BROWN);
  giveSet(game, "p1", LIGHT_BLUE);
  setup?.(game);
  return game;
}

function rejection(state: GameState, tileIndex: number, playerId = "p1") {
  return actionRejection(state, playerId, build(tileIndex));
}

const buildings = (state: GameState, tiles: number[]) => tiles.map((i) => state.properties[i]!.buildings);

describe("building a house", () => {
  it("takes the house cost and adds a house", () => {
    const { state, events } = play(withSets(), build(MUDBROOK));

    expect(state.players[0]!.cash).toBe(1500 - 50);
    expect(state.properties[MUDBROOK]).toEqual({ owner: "p1", buildings: 1, mortgaged: false });
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events).toEqual([
      { type: "built", playerId: "p1", tileIndex: MUDBROOK, buildings: 1, cost: 50 },
      { type: "payment", from: "p1", to: "bank", amount: 50, reason: "building", tileIndex: MUDBROOK },
    ]);
  });

  it("uses each set's own house cost", () => {
    const game = withSets((g) => giveSet(g, "p1", groupTiles("darkBlue")));
    const [, royalHeights] = groupTiles("darkBlue");

    const { state } = play(game, build(royalHeights!));

    expect(state.players[0]!.cash).toBe(1500 - tile(royalHeights!).houseCost);
    expect(tile(royalHeights!).houseCost).toBe(200);
  });

  it("is allowed before rolling, in jail too, and after moving", () => {
    const beforeRoll = withSets((g) => (g.turn.stage = { type: "awaitingRoll" }));
    const inJail = withSets((g) => {
      g.turn.stage = { type: "awaitingRoll" };
      g.players[0]!.inJail = true;
    });

    expect(rejection(beforeRoll, MUDBROOK)).toBeNull();
    expect(rejection(inJail, MUDBROOK)).toBeNull();
    expect(rejection(withSets(), MUDBROOK)).toBeNull();
  });

  it("doesn't change the state it was given", () => {
    const game = deepFreeze(withSets());

    expect(() => applyAction(game, "p1", build(MUDBROOK))).not.toThrow();
    expect(game.properties[MUDBROOK]!.buildings).toBe(0);
  });

  it("raises the rent other players pay", () => {
    const game = withRolls(withSets(), [1, 2]);
    const built = play(game, build(MUDBROOK), build(CLAYTON_ROW), build(CLAYTON_ROW), "endTurn").state;

    const { state, events } = play(built, "roll");

    expect(state.players[1]!.position).toBe(CLAYTON_ROW);
    expect(events).toContainEqual({
      type: "payment",
      from: "p2",
      to: "p1",
      amount: tile(CLAYTON_ROW).rent[2],
      reason: "rent",
      tileIndex: CLAYTON_ROW,
    });
  });
});

describe("building evenly", () => {
  it("rejects a second house before every tile in the set has one", () => {
    const state = play(withSets(), build(SEABREEZE)).state;

    expect(rejection(state, SEABREEZE)?.reason).toBe(
      "Build on Coral Bay and Lagoon Street first: houses go up evenly across a set",
    );
    const after = play(state, build(LAGOON_STREET)).state;
    expect(rejection(after, SEABREEZE)?.reason).toBe("Build on Coral Bay first: houses go up evenly across a set");
    expect(rejection(after, CORAL_BAY)).toBeNull();
  });

  it("allows the next round once the set is level", () => {
    const { state } = play(withSets(), build(SEABREEZE), build(CORAL_BAY), build(LAGOON_STREET), build(CORAL_BAY));

    expect(buildings(state, LIGHT_BLUE)).toEqual([1, 2, 1]);
  });

  it("lists only the tiles that can go up next", () => {
    const state = play(withSets(), build(SEABREEZE), build(MUDBROOK)).state;

    expect(actionTiles(state, "p1", "build")).toEqual([CLAYTON_ROW, CORAL_BAY, LAGOON_STREET]);
  });
});

describe("hotels", () => {
  /** Brown with 4 houses on Mudbrook and `clayton` on Clayton Row. */
  const brownBuilt = (clayton: number) =>
    withSets((g) => {
      g.properties[MUDBROOK]!.buildings = 4;
      g.properties[CLAYTON_ROW]!.buildings = clayton;
    });

  it("replaces 4 houses for one more house cost", () => {
    const { state, events } = play(brownBuilt(4), build(MUDBROOK));

    expect(state.properties[MUDBROOK]!.buildings).toBe(HOTEL);
    expect(state.players[0]!.cash).toBe(1500 - 50);
    expect(events[0]).toEqual({ type: "built", playerId: "p1", tileIndex: MUDBROOK, buildings: HOTEL, cost: 50 });
  });

  it("needs 4 houses on every tile in the set", () => {
    expect(rejection(brownBuilt(3), MUDBROOK)?.reason).toBe(
      "Build on Clayton Row first: houses go up evenly across a set",
    );
  });

  it("is the most a tile can have", () => {
    const state = withSets((g) => {
      g.properties[MUDBROOK]!.buildings = HOTEL;
      g.properties[CLAYTON_ROW]!.buildings = HOTEL;
    });

    expect(rejection(state, MUDBROOK)?.reason).toBe("Mudbrook already has a hotel");
    expect(actionTiles(state, "p1", "build")).toEqual(LIGHT_BLUE);
  });
});

describe("building is rejected", () => {
  it("without the whole colour set", () => {
    const state = withSets((g) => (g.properties[CORAL_BAY]!.owner = "p2"));

    expect(rejection(state, SEABREEZE)).toEqual({
      code: "notAllowed",
      reason: "To build on Seabreeze you need its whole set: you don't own Coral Bay",
    });
    expect(rejection(state, LAGOON_STREET)?.code).toBe("notAllowed");
  });

  it("names every tile still missing from the set", () => {
    const state = withSets((g) => {
      g.properties[SEABREEZE]!.owner = null;
      g.properties[CORAL_BAY]!.owner = "p2";
    });

    expect(rejection(state, LAGOON_STREET)?.reason).toBe(
      "To build on Lagoon Street you need its whole set: you don't own Seabreeze and Coral Bay",
    );
  });

  it("while a tile in the set is mortgaged", () => {
    const state = withSets((g) => (g.properties[CLAYTON_ROW]!.mortgaged = true));

    expect(rejection(state, MUDBROOK)?.reason).toBe("You can't build on Mudbrook while Clayton Row is mortgaged");
    expect(rejection(state, CLAYTON_ROW)?.reason).toBe("You can't build on Clayton Row while Clayton Row is mortgaged");
  });

  it("without enough cash", () => {
    const state = withSets((g) => (g.players[0]!.cash = 49));

    expect(rejection(state, MUDBROOK)?.reason).toBe("You need $50 to build on Mudbrook and you have $49");
  });

  it("on someone else's tile", () => {
    const state = withSets((g) => giveSet(g, "p2", groupTiles("pink")));

    expect(rejection(state, groupTiles("pink")[0]!)?.reason).toBe("You don't own Rosewood");
  });

  it("on stations, utilities and other tiles", () => {
    const state = withSets((g) => (g.properties[NORTH_STATION]!.owner = "p1"));

    expect(rejection(state, NORTH_STATION)?.reason).toBe(
      "North Station can't have houses: only colour properties can",
    );
    expect(rejection(state, START)?.reason).toBe("Start can't have houses: only colour properties can");
  });

  it("while a buy decision is open", () => {
    const state = withSets((g) => (g.turn.stage = { type: "awaitingBuyDecision", tileIndex: 11 }));

    expect(rejection(state, MUDBROOK)?.code).toBe("wrongStage");
  });

  it("on another player's turn", () => {
    const state = withSets((g) => (g.currentPlayerIndex = 1));

    expect(rejection(state, MUDBROOK)?.code).toBe("notYourTurn");
  });
});

describe("available building", () => {
  it("is offered only when some tile can take a house", () => {
    expect(availableActions(withSets(), "p1")).toEqual(["endTurn", "build"]);
    expect(availableActions(atStage(newGame(3), { type: "awaitingEndTurn" }), "p1")).toEqual(["endTurn"]);
    expect(availableActions(withSets((g) => (g.players[0]!.cash = 0)), "p1")).toEqual(["endTurn"]);
  });

  it("lists every tile of the player's whole sets", () => {
    expect(actionTiles(withSets(), "p1", "build")).toEqual([...BROWN, ...LIGHT_BLUE]);
    expect(actionTiles(withSets(), "p2", "build")).toEqual([]);
  });
});
