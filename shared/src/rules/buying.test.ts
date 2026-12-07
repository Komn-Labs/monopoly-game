import { describe, expect, it } from "vitest";
import { BOARD, applyAction, availableActions, ownedTiles, type GameState, type OwnableTile } from "../index.js";
import { atStage, newGame, play, withRolls } from "../testUtils.js";

// Tiles reached from Start with one roll.
const CLAYTON_ROW = 3; // property, $60 — roll [1, 2]
const INCOME_TAX = 4; // tax — roll [1, 3]
const NORTH_STATION = 5; // station, $200 — roll [2, 3]
const SEABREEZE = 6; // property, $100 — roll [3, 3] (doubles)
const POWER_COMPANY = 12; // utility, $150 — roll [6, 6] (doubles)

const tile = (index: number) => BOARD[index] as OwnableTile;

/** p1 has rolled [1, 2] from Start and landed on Clayton Row. */
function onClaytonRow(setup?: (game: GameState) => void, settings?: Parameters<typeof newGame>[1]): GameState {
  const game = withRolls(newGame(3, settings), [1, 2]);
  setup?.(game);
  return play(game, "roll").state;
}

describe("landing on an unowned tile", () => {
  it("waits for the player to buy or decline", () => {
    const state = onClaytonRow();

    expect(state.players[0]!.position).toBe(CLAYTON_ROW);
    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: CLAYTON_ROW });
    expect(availableActions(state, "p1")).toEqual(["buy", "decline", "declareBankruptcy"]);
    expect(availableActions(state, "p2")).toEqual([]);
  });

  it.each([
    ["a station", NORTH_STATION, [2, 3]],
    ["a utility", POWER_COMPANY, [6, 6]],
    ["a property", SEABREEZE, [3, 3]],
  ] as const)("offers %s", (_kind, index, dice) => {
    const { state } = play(withRolls(newGame(3), dice), "roll");

    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: index });
  });

  it("offers nothing on a tile that can't be owned", () => {
    const { state } = play(withRolls(newGame(3), [1, 3]), "roll");

    expect(state.players[0]!.position).toBe(INCOME_TAX);
    expect(state.turn.stage.type).not.toBe("awaitingBuyDecision");
    expect(availableActions(state, "p1")).not.toContain("buy");
  });
});

describe("buying", () => {
  it("takes the price and makes the player the owner", () => {
    const { state, events } = play(onClaytonRow(), "buy");

    expect(state.players[0]!.cash).toBe(1500 - tile(CLAYTON_ROW).price);
    expect(state.properties[CLAYTON_ROW]).toEqual({ owner: "p1", buildings: 0, mortgaged: false });
    expect(ownedTiles(state, "p1")).toEqual([CLAYTON_ROW]);
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events).toEqual([
      { type: "bought", playerId: "p1", tileIndex: CLAYTON_ROW, price: 60 },
      { type: "payment", from: "p1", to: "bank", amount: 60, reason: "purchase", tileIndex: CLAYTON_ROW },
    ]);
  });

  it("works for stations and utilities too", () => {
    const station = play(withRolls(newGame(3), [2, 3]), "roll", "buy").state;
    const utility = play(withRolls(newGame(3), [6, 6]), "roll", "buy").state;

    expect(station.properties[NORTH_STATION]!.owner).toBe("p1");
    expect(station.players[0]!.cash).toBe(1500 - 200);
    expect(utility.properties[POWER_COMPANY]!.owner).toBe("p1");
    expect(utility.players[0]!.cash).toBe(1500 - 150);
  });

  it("works with exactly enough cash, leaving $0", () => {
    const state = onClaytonRow((game) => (game.players[0]!.cash = 60));

    expect(play(state, "buy").state.players[0]!.cash).toBe(0);
  });

  it("lets the player roll again after doubles", () => {
    const game = withRolls(newGame(3), [3, 3], [1, 2]);
    const afterBuy = play(game, "roll", "buy").state;

    expect(afterBuy.properties[SEABREEZE]!.owner).toBe("p1");
    expect(afterBuy.turn.stage).toEqual({ type: "awaitingRoll" });
    expect(afterBuy.currentPlayerIndex).toBe(0);

    const afterRoll = play(afterBuy, "roll").state;
    expect(afterRoll.players[0]!.position).toBe(SEABREEZE + 3);
  });

  it("doesn't change anything for other players", () => {
    const before = onClaytonRow();
    const after = play(before, "buy").state;

    expect(after.players.slice(1)).toEqual(before.players.slice(1));
  });
});

describe("declining with auctions off", () => {
  const noAuctions = { auctions: false };

  it("leaves the tile unowned and the cash unchanged", () => {
    const { state, events } = play(onClaytonRow(undefined, noAuctions), "decline");

    expect(state.players[0]!.cash).toBe(1500);
    expect(state.properties[CLAYTON_ROW]!.owner).toBeNull();
    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(events).toEqual([{ type: "declined", playerId: "p1", tileIndex: CLAYTON_ROW }]);
  });

  it("lets the player roll again after doubles", () => {
    const { state } = play(withRolls(newGame(3, noAuctions), [3, 3]), "roll", "decline");

    expect(state.turn.stage).toEqual({ type: "awaitingRoll" });
  });

  it("means the next player to land there is offered it", () => {
    // p1 lands on Clayton Row and declines; p2 rolls [1, 2] to the same tile.
    const game = withRolls(newGame(3, noAuctions), [1, 2], [1, 2]);
    const { state } = play(game, "roll", "decline", "endTurn", "roll");

    expect(state.currentPlayerIndex).toBe(1);
    expect(state.turn.stage).toEqual({ type: "awaitingBuyDecision", tileIndex: CLAYTON_ROW });
  });
});

describe("buying is refused", () => {
  it("without enough cash, and only declining is offered", () => {
    const state = onClaytonRow((game) => (game.players[0]!.cash = 59));
    const result = applyAction(state, "p1", { type: "buy" });

    expect(result).toMatchObject({ ok: false, code: "notAllowed" });
    if (!result.ok) expect(result.reason).toBe("You need $60 to buy Clayton Row and you have $59");
    expect(availableActions(state, "p1")).toEqual(["decline", "declareBankruptcy"]);
    expect(play(state, "decline").state.players[0]!.cash).toBe(59);
  });

  it("for a tile someone already owns: it isn't offered", () => {
    const state = onClaytonRow((game) => {
      game.properties[CLAYTON_ROW]!.owner = "p2";
    });

    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
    expect(applyAction(state, "p1", { type: "buy" })).toMatchObject({ ok: false, code: "wrongStage" });
  });

  it("for a tile the player already owns: it isn't offered", () => {
    const state = onClaytonRow((game) => {
      game.properties[CLAYTON_ROW]!.owner = "p1";
    });

    expect(state.turn.stage).toEqual({ type: "awaitingEndTurn" });
  });

  it("for an owned tile even if the game is wrongly waiting to sell it", () => {
    const game = atStage(newGame(3), { type: "awaitingBuyDecision", tileIndex: CLAYTON_ROW });
    game.properties[CLAYTON_ROW]!.owner = "p2";

    expect(applyAction(game, "p1", { type: "buy" })).toMatchObject({
      ok: false,
      code: "notAllowed",
      reason: "Clayton Row is already owned",
    });
  });

  it("for a tile that can't be owned", () => {
    const game = atStage(newGame(3), { type: "awaitingBuyDecision", tileIndex: INCOME_TAX });

    expect(applyAction(game, "p1", { type: "buy" })).toMatchObject({ ok: false, code: "notAllowed" });
    expect(applyAction(game, "p1", { type: "decline" })).toMatchObject({ ok: false, code: "notAllowed" });
  });

  it("for anyone but the current player", () => {
    const state = onClaytonRow();

    expect(applyAction(state, "p2", { type: "buy" })).toMatchObject({ ok: false, code: "notYourTurn" });
    expect(applyAction(state, "p2", { type: "decline" })).toMatchObject({ ok: false, code: "notYourTurn" });
  });

  it("twice: after buying, the decision is over", () => {
    const state = play(onClaytonRow(), "buy").state;

    expect(applyAction(state, "p1", { type: "buy" })).toMatchObject({ ok: false, code: "wrongStage" });
  });
});
