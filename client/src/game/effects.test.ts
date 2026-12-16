/** What each event shows on screen (effects.ts). */
import { describe, expect, it } from "vitest";
import { createGame, type GameEvent } from "@game/shared";
import { effectsOf } from "./effects.js";

const view = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "effects",
});

const tiles = (event: GameEvent) =>
  effectsOf(event, view).map((effect) => (effect.kind === "tile" ? `${effect.tileIndex} ${effect.how}` : effect.kind));

describe("effects of events", () => {
  it("flies money from the payer to the receiver", () => {
    const paid: GameEvent = { type: "payment", from: "a", to: "b", amount: 14, reason: "rent" };
    expect(effectsOf(paid, view)).toEqual([{ kind: "money", from: "a", to: "b", amount: 14 }]);
    expect(effectsOf({ ...paid, amount: 0 }, view)).toEqual([]);
  });

  it("marks a tile bought, at the buy price or at auction", () => {
    expect(tiles({ type: "bought", playerId: "a", tileIndex: 1, price: 60 })).toEqual(["1 bought"]);
    expect(tiles({ type: "auctionWon", playerId: "b", tileIndex: 3, price: 80 })).toEqual(["3 bought"]);
  });

  it("marks every tile that changes hands in a trade", () => {
    const give = { tiles: [1, 3], cash: 0, jailCards: 0 };
    const get = { tiles: [6], cash: 50, jailCards: 0 };
    expect(tiles({ type: "tradeAccepted", offerId: 1, from: "a", to: "b", give, get })).toEqual([
      "1 bought",
      "3 bought",
      "6 bought",
    ]);
  });

  it("marks a bankrupt player's tiles only when another player gets them", () => {
    const gone: GameEvent = { type: "wentBankrupt", playerId: "a", creditorId: "b", tiles: [1, 3] };
    expect(tiles(gone)).toEqual(["1 bought", "3 bought"]);
    expect(tiles({ ...gone, creditorId: null })).toEqual([]);
  });

  it("marks building, selling and mortgaging", () => {
    expect(tiles({ type: "built", playerId: "a", tileIndex: 1, buildings: 1, cost: 50 })).toEqual(["1 built"]);
    expect(tiles({ type: "soldBuilding", playerId: "a", tileIndex: 1, buildings: 0, amount: 25 })).toEqual(["1 sold"]);
    expect(tiles({ type: "mortgaged", playerId: "a", tileIndex: 5, amount: 100 })).toEqual(["5 mortgaged"]);
    expect(tiles({ type: "unmortgaged", playerId: "a", tileIndex: 5, cost: 110 })).toEqual(["5 unmortgaged"]);
  });

  it("pulses the tile a card is drawn from: where the player stands", () => {
    const standing = { ...view, players: view.players.map((p) => (p.id === "a" ? { ...p, position: 7 } : p)) };
    expect(effectsOf({ type: "drewCard", playerId: "a", deck: "chance", cardId: 0 }, standing)).toEqual([
      { kind: "tile", tileIndex: 7, how: "drew" },
    ]);
  });
});
