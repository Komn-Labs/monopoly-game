import { describe, expect, it } from "vitest";
import { applyAction, createGame, tileNamed, type GameState } from "@game/shared";
import { NOBODY } from "../game/viewer.js";
import { afterBuying, watchedSale } from "./buyInfo.js";

const place = tileNamed("Honey Way");
const start = createGame({ players: ["ann", "bob", "cas"].map((id, i) => ({ id, name: id, color: `#${i}${i}${i}` })), seed: "buying" });
/** Ann stands on Honey Way, which is for sale. */
const landed: GameState = {
  ...start,
  players: start.players.map((p) => (p.id === "ann" ? { ...p, position: place } : p)),
  turn: { ...start.turn, stage: { type: "awaitingBuyDecision", tileIndex: place } },
};
const after = (type: "buy" | "decline"): GameState => {
  const result = applyAction(landed, "ann", { type });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};

describe("the card the others see", () => {
  it("is the place for sale, for everyone but the player deciding", () => {
    expect(["bob", "cas", NOBODY].map((me) => watchedSale(landed, me, false))).toEqual([place, place, place]);
    expect(watchedSale(landed, "ann", false)).toBeNull();
  });

  it("isn't there on one screen, where the buttons are for whoever's turn it is", () => {
    expect(watchedSale(landed, null, false)).toBeNull();
  });

  it("waits until the piece has arrived, and goes when they have decided", () => {
    expect(watchedSale(landed, "bob", true)).toBeNull();
    for (const decided of [start, after("buy"), after("decline")]) expect(watchedSale(decided, "bob", false)).toBeNull();
  });
});

describe("the card after pressing Buy", () => {
  const purchase = { playerId: "ann", tileIndex: place };

  it("opens once the place is theirs and nothing is playing", () => {
    expect(afterBuying(after("buy"), purchase, true)).toBe("wait");
    expect(afterBuying(after("buy"), purchase, false)).toBe("open");
  });

  it("waits while the move is on its way", () => {
    expect(afterBuying(landed, purchase, false)).toBe("wait");
  });

  it("stays away if it went to auction or to someone else", () => {
    expect(afterBuying(after("decline"), purchase, false)).toBe("drop");
    const bobs = { ...after("buy"), properties: { ...after("buy").properties, [place]: { owner: "bob", buildings: 0, mortgaged: false } } };
    expect(afterBuying(bobs, purchase, false)).toBe("drop");
  });
});
