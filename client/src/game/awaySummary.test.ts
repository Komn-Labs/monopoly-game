import { describe, expect, it } from "vitest";
import { createGame, tileName, tileNamed, type GameEvent, type GameState } from "@game/shared";
import { transfer } from "../../../shared/src/rules/money.js";
import { awaySummary, missedLines, type MissedMove } from "./awaySummary.js";
import { potName } from "./words.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "away",
});
const ann = game.players[0]!;
const ben = game.players[1]!;
const tile = tileNamed;
const move = (events: GameEvent[], after: GameState = game): MissedMove => ({ events, after });

describe("awaySummary", () => {
  it("speaks in the words of the game's own theme", () => {
    const encore: GameState = { ...game, settings: { ...game.settings, themeId: "lastEncore" }, debts: [{ from: ann.id, to: "pot", amount: 50, reason: "tax" }] };
    const street = tile("Royal Heights");
    expect(tileName(encore, street)).not.toBe("Royal Heights");
    const lines = missedLines([move([{ type: "bought", playerId: ben.id, tileIndex: street, price: 400 }], encore)], ann.id);
    expect(lines).toEqual([`${ben.name} bought ${tileName(encore, street)} for $400`]);
    expect(potName(encore)).not.toBe(potName(game));
    expect(awaySummary(lines, encore, ann.id).debts).toEqual([`You owe ${potName(encore)} $50`]);
  });

  it("says who bought what, and for how much", () => {
    const s = missedLines([move([{ type: "bought", playerId: ben.id, tileIndex: tile("Royal Heights"), price: 400 }])], ann.id);
    expect(s).toEqual([`${ben.name} bought Royal Heights for $400`]);
  });

  it("adds up money paid to the player, and says from whom for rent", () => {
    const rent = (amount: number): GameEvent => ({ type: "payment", from: ben.id, to: ann.id, amount, reason: "rent", tileIndex: tile("Mudbrook") });
    const s = missedLines([move([rent(40)]), move([rent(20)])], ann.id);
    expect(s).toEqual([`You received $60 in rent from ${ben.name}`]);
  });

  it("says what the player paid, and keeps other people's money out of it", () => {
    const s = missedLines(
      [
        move([
          { type: "payment", from: ann.id, to: ben.id, amount: 150, reason: "rent", tileIndex: tile("Mudbrook") },
          { type: "payment", from: ann.id, to: "bank", amount: 100, reason: "tax", tileIndex: tile("Luxury Tax") },
          { type: "payment", from: ben.id, to: "bank", amount: 200, reason: "tax", tileIndex: tile("Income Tax") },
          { type: "payment", from: ann.id, to: "bank", amount: 400, reason: "purchase", tileIndex: tile("Royal Heights") },
        ]),
      ],
      ann.id,
    );
    expect(s).toEqual([`You paid $150 in rent to ${ben.name}`, "You paid $100 in tax"]);
  });

  it("lists the offers that wait for the player's answer now, not offers already answered", () => {
    const offered: GameState = { ...game, offers: [{ id: 1, from: ben.id, to: ann.id, give: { cash: 100, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } }] };
    expect(awaySummary([], offered, ann.id).offers).toEqual([`${ben.name} offered you a trade`]);
    expect(awaySummary([], game, ann.id).offers).toEqual([]);
    expect(awaySummary([], { ...offered, offers: [{ ...offered.offers[0]!, to: "someone" }] }, ann.id).offers).toEqual([]);
  });

  it("says whose turn it is, and, if it is the player's, when their time ends", () => {
    const theirs = awaySummary([], game, ann.id, 41_500);
    expect(theirs.turn).toEqual({ mine: true, text: "It is your turn", until: 41_500 });
    const other = awaySummary([], { ...game, currentPlayerIndex: 1 }, ann.id, 41_500);
    expect(other.turn).toEqual({ mine: false, text: `It is ${ben.name}’s turn`, until: null });
    expect(awaySummary([], game, ann.id).turn.until).toBeNull();
  });

  it("says when someone answered the player's offer, went to jail or left", () => {
    const give = { cash: 0, tiles: [], jailCards: 0 };
    const s = missedLines(
      [
        move([
          { type: "tradeAccepted", offerId: 3, from: ann.id, to: ben.id, give, get: give },
          { type: "tradeDeclined", offerId: 4, from: ann.id, to: ben.id },
          { type: "wentToJail", playerId: ben.id, reason: "goToJailTile" } as GameEvent,
        ]),
      ],
      ann.id,
    );
    expect(s).toEqual([`${ben.name} accepted your offer`, `${ben.name} turned your offer down`, `${ben.name} went to jail`]);
  });

  it("keeps long stories short: four lines of a kind at most", () => {
    const buys = [1, 3, 6, 8, 9].map((i): GameEvent => ({ type: "bought", playerId: ben.id, tileIndex: i, price: 100 }));
    const s = missedLines([move(buys)], ann.id);
    expect(s).toHaveLength(4);
    expect(s[3]).toBe("…and 2 more");
  });

  it("has nothing to say about moves with nothing in them for this player", () => {
    const s = missedLines([move([{ type: "diceRolled", playerId: ben.id, dice: [1, 2], doubles: false }, { type: "moved", playerId: ben.id, from: 0, to: 3, steps: 3 }])], ann.id);
    expect(s).toEqual([]);
  });

  it("says nothing of payments another line already tells: an auction's price, a trade's cash, a player leaving", () => {
    const pay = (reason: "auction" | "trade" | "bankruptcy", from: string, to: string): GameEvent => ({ type: "payment", from, to, amount: 60, reason } as GameEvent);
    const s = missedLines(
      [move([{ type: "auctionWon", playerId: ann.id, tileIndex: tile("Mudbrook"), price: 60 }, pay("auction", ann.id, "bank"), pay("trade", ben.id, ann.id), pay("bankruptcy", ann.id, "bank")])],
      ann.id,
    );
    expect(s).toEqual(["You won the auction for Mudbrook at $60"]);
  });

  it("says who owes money now, and how much is left of it: not a debt that has been paid since", () => {
    const g = structuredClone(game);
    g.players[1]!.cash = 120;
    const events = transfer(g, ben.id, ann.id, 200, "rent", tile("Mudbrook"));
    const lines = missedLines([move(events, g)], ann.id);
    expect(lines).toEqual([`You received $120 in rent from ${ben.name}`]);
    expect(awaySummary(lines, g, ann.id).debts).toEqual([`${ben.name} owes you $80`]);
    expect(awaySummary([], g, ben.id).debts).toEqual([`You owe ${ann.name} $80`]);
    g.players[1]!.cash = 0;
    transfer(g, "bank", ben.id, 100, "mortgage");
    expect(awaySummary(lines, g, ann.id).debts).toEqual([]);
  });
});
