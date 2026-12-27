import { describe, expect, it } from "vitest";
import { WORDS, createGame, tileNamed, type GameEvent } from "@game/shared";
import { describeEvent } from "./describeEvent.js";

const state = createGame({
  players: [
    { id: "r", name: "Red", color: "#f00" },
    { id: "b", name: "Blue", color: "#00f" },
  ],
  seed: "log",
});

const text = (event: GameEvent) => describeEvent(event, state)?.text;
const tax = tileNamed("Income Tax");

describe("describeEvent", () => {
  it.each<[GameEvent, string]>([
    [{ type: "turnStarted", playerId: "b", turnNumber: 2 }, "Blue's turn"],
    [{ type: "wentOnHoliday", playerId: "r", missesNextTurn: true }, "Red is on holiday and misses their next turn"],
    [
      { type: "wentOnHoliday", playerId: "r", missesNextTurn: false },
      "Red reached Holiday on doubles: no extra roll, but no turn missed",
    ],
    [{ type: "turnSkipped", playerId: "r" }, "Red's turn is skipped: back from holiday"],
    [{ type: "diceRolled", playerId: "r", dice: [3, 4], doubles: false }, "Red rolled 3 + 4"],
    [{ type: "diceRolled", playerId: "r", dice: [2, 2], doubles: true }, "Red rolled 2 + 2 (doubles!)"],
    [{ type: "moved", playerId: "r", from: 0, to: 5, steps: 5 }, "Red moved to North Station"],
    [{ type: "moved", playerId: "r", from: 7, to: 4, steps: -3 }, "Red moved back 3 to Income Tax"],
    [{ type: "bought", playerId: "r", tileIndex: 5, price: 200 }, "Red bought North Station for $200"],
    [{ type: "declined", playerId: "b", tileIndex: 5 }, "Blue didn't buy North Station"],
    [{ type: "built", playerId: "r", tileIndex: 1, buildings: 1, cost: 50 }, "Red built a house on Mudbrook for $50"],
    [
      { type: "built", playerId: "r", tileIndex: 1, buildings: 3, cost: 50 },
      "Red built a house on Mudbrook for $50 (3 houses now)",
    ],
    [{ type: "built", playerId: "r", tileIndex: 1, buildings: 5, cost: 50 }, "Red built a hotel on Mudbrook for $50"],
    [
      { type: "soldBuilding", playerId: "r", tileIndex: 1, buildings: 2, amount: 25 },
      "Red sold a house on Mudbrook for $25 (2 houses left)",
    ],
    [
      { type: "soldBuilding", playerId: "r", tileIndex: 1, buildings: 1, amount: 25 },
      "Red sold a house on Mudbrook for $25 (1 house left)",
    ],
    [
      { type: "soldBuilding", playerId: "r", tileIndex: 1, buildings: 0, amount: 25 },
      "Red sold a house on Mudbrook for $25 (no houses left)",
    ],
    [
      { type: "soldBuilding", playerId: "r", tileIndex: 1, buildings: 4, amount: 25 },
      "Red sold the hotel on Mudbrook for $25 (4 houses left)",
    ],
    [{ type: "mortgaged", playerId: "r", tileIndex: 5, amount: 100 }, "Red mortgaged North Station for $100"],
    [{ type: "unmortgaged", playerId: "r", tileIndex: 5, cost: 110 }, "Red paid $110 to unmortgage North Station"],
    [
      { type: "rentWaived", playerId: "r", ownerId: "b", tileIndex: 5, reason: "mortgaged" },
      "No rent on North Station: it's mortgaged",
    ],
    [
      { type: "rentWaived", playerId: "r", ownerId: "b", tileIndex: 5, reason: "ownerInJail" },
      "No rent on North Station: Blue is in jail",
    ],
    [
      { type: "drewCard", playerId: "r", deck: "chance", cardId: 0 },
      `Red drew a Surprise card: "${WORDS.city.decks.chance.cards[0]}"`,
    ],
    [
      { type: "wentToJail", playerId: "r", reason: "threeDoubles" },
      "Red rolled three doubles in a row and went to jail",
    ],
    [{ type: "wentToJail", playerId: "r", reason: "goToJailTile" }, "Red was sent to jail"],
    [{ type: "wentToJail", playerId: "r", reason: "card" }, "Red went to jail"],
    [
      { type: "stayedInJail", playerId: "r", failedRolls: 2 },
      "Red didn't roll doubles and stays in jail (attempt 2 of 3)",
    ],
    [{ type: "stayedInJail", playerId: "r", failedRolls: 3 }, "Red stays in jail until the $50 fine is paid"],
    [{ type: "leftJail", playerId: "r", how: "rolledDoubles" }, "Red rolled doubles and is out of jail"],
    [{ type: "leftJail", playerId: "r", how: "paidFine" }, "Red is out of jail"],
    [{ type: "leftJail", playerId: "r", how: "usedCard" }, "Red used a get out of jail card and is out of jail"],
    [
      { type: "leftJail", playerId: "r", how: "thirdFailedRoll" },
      "Red paid after a third failed roll and is out of jail",
    ],
  ])("%o", (event, expected) => {
    expect(text(event)).toBe(expected);
  });

  describe("payments", () => {
    it.each<[GameEvent, string]>([
      [
        { type: "payment", from: "bank", to: "r", amount: 200, reason: "passedStart" },
        "Red passed Start and collected $200",
      ],
      [
        { type: "payment", from: "bank", to: "r", amount: 300, reason: "landedOnStart" },
        "Red landed right on Start and collected $300",
      ],
      [
        { type: "payment", from: "r", to: "b", amount: 14, reason: "rent", tileIndex: 5 },
        "Red paid $14 rent to Blue for North Station",
      ],
      [{ type: "payment", from: "r", to: "bank", amount: 200, reason: "tax", tileIndex: tax }, "Red paid $200 Income Tax"],
      [
        { type: "payment", from: "r", to: "pot", amount: 200, reason: "tax", tileIndex: tax },
        "Red paid $200 Income Tax into the Holiday pot",
      ],
      [{ type: "payment", from: "r", to: "bank", amount: 50, reason: "jailFine" }, "Red paid the $50 jail fine"],
      [
        { type: "payment", from: "pot", to: "b", amount: 350, reason: "holidayPot" },
        "Blue collected $350 from the Holiday pot",
      ],
      [{ type: "payment", from: "bank", to: "r", amount: 50, reason: "card" }, "Red collected $50"],
      [{ type: "payment", from: "r", to: "bank", amount: 15, reason: "card" }, "Red paid $15"],
      [{ type: "payment", from: "b", to: "r", amount: 10, reason: "card" }, "Blue paid Red $10"],
    ])("%o", (event, expected) => {
      expect(text(event)).toBe(expected);
    });

    it("leaves purchases to the bought event", () => {
      expect(describeEvent({ type: "payment", from: "r", to: "bank", amount: 60, reason: "purchase" }, state)).toBeNull();
    });

    it("leaves building costs to the built event", () => {
      expect(describeEvent({ type: "payment", from: "r", to: "bank", amount: 50, reason: "building" }, state)).toBeNull();
    });

    it("leaves mortgage money to the mortgaged and unmortgaged events", () => {
      expect(describeEvent({ type: "payment", from: "bank", to: "r", amount: 100, reason: "mortgage" }, state)).toBeNull();
      expect(describeEvent({ type: "payment", from: "r", to: "bank", amount: 110, reason: "unmortgage" }, state)).toBeNull();
    });

    it("leaves building sales to the soldBuilding event", () => {
      expect(
        describeEvent({ type: "payment", from: "bank", to: "r", amount: 25, reason: "buildingSale" }, state),
      ).toBeNull();
    });

    it("colours the entry by the player who paid, or who received from the bank or pot", () => {
      const of = (event: GameEvent) => describeEvent(event, state)?.playerId;
      expect(of({ type: "payment", from: "r", to: "b", amount: 14, reason: "rent" })).toBe("r");
      expect(of({ type: "payment", from: "bank", to: "b", amount: 200, reason: "passedStart" })).toBe("b");
      expect(of({ type: "payment", from: "pot", to: "r", amount: 5, reason: "holidayPot" })).toBe("r");
    });
  });

  describe("debts", () => {
    it("says who owes whom, and when it is paid", () => {
      const a = state.players[0]!;
      const b = state.players[1]!;
      expect(text({ type: "debtOwed", from: a.id, to: b.id, amount: 30, reason: "card" })).toBe(
        `${a.name} can't pay it all and owes ${b.name} $30`,
      );
      expect(text({ type: "debtOwed", from: a.id, to: "bank", amount: 5, reason: "tax" })).toBe(
        `${a.name} can't pay it all and owes the bank $5`,
      );
      expect(text({ type: "payment", from: a.id, to: "pot", amount: 5, reason: "tax", debt: true })).toBe(
        `${a.name} paid the Holiday pot $5 that was owed`,
      );
      expect(text({ type: "payment", from: a.id, to: b.id, amount: 30, reason: "rent", debt: true })).toBe(
        `${a.name} paid ${b.name} $30 that was owed`,
      );
    });
  });

  describe("bankruptcy", () => {
    it("says where the property went", () => {
      const [a, b] = [state.players[0]!, state.players[1]!];
      const gone = (creditorId: string | null, tiles: number[]) => text({ type: "wentBankrupt", playerId: a.id, creditorId, tiles });

      expect(gone(b.id, [1, 3])).toBe(`${a.name} went bankrupt: ${b.name} gets 2 properties`);
      expect(gone(null, [1])).toBe(`${a.name} went bankrupt: 1 property goes back to the bank`);
      expect(gone(null, [1, 3])).toBe(`${a.name} went bankrupt: 2 properties go back to the bank`);
      expect(gone(b.id, [])).toBe(`${a.name} went bankrupt`);
    });

    it("says why the server took a player out, and that their property goes back to the bank", () => {
      const a = state.players[0]!;
      const removed = (reason: "left" | "disconnected" | "idle" | "kicked", tiles: number[]) => text({ type: "playerRemoved", playerId: a.id, reason, tiles });

      expect(removed("left", [])).toBe(`${a.name} left the game`);
      expect(removed("disconnected", [1])).toBe(`${a.name} was removed: not back in time after losing the connection; 1 property goes back to the bank`);
      expect(removed("idle", [1, 3])).toBe(`${a.name} was removed: didn't play in time; 2 properties go back to the bank`);
      expect(removed("kicked", [])).toBe(`${a.name} was kicked: all the other players agreed`);
    });

    it("tells of a vote to kick: it opening, and each vote with the count", () => {
      const [a, b] = state.players;
      expect(text({ type: "kickOpened", playerId: a!.id })).toBe(`${a!.name} hasn't played for a while: the others can vote to kick them`);
      expect(text({ type: "kickVoted", voterId: b!.id, targetId: a!.id, votes: 1, needed: 2 })).toBe(`${b!.name} voted to kick ${a!.name} (1 of 2)`);
    });

    it("names the winner", () => {
      const winner = state.players[1]!;
      expect(text({ type: "gameOver", winnerId: winner.id })).toBe(`${winner.name} wins the game!`);
    });

    it("says the game reached its turn limit", () => {
      expect(text({ type: "turnLimitReached", turns: 600 })).toBe(
        "The game reached its turn limit after 600 turns: the richest player wins",
      );
    });

    it("leaves the cash payment to that sentence", () => {
      expect(text({ type: "payment", from: state.players[0]!.id, to: "bank", amount: 5, reason: "bankruptcy" })).toBeUndefined();
    });
  });

  describe("trades", () => {
    const side = (over: Partial<{ cash: number; tiles: number[]; jailCards: number }> = {}) => ({
      cash: 0,
      tiles: [],
      jailCards: 0,
      ...over,
    });
    const mud = tileNamed("Mudbrook");
    const north = tileNamed("North Station");

    it.each<[GameEvent, string]>([
      [
        { type: "tradeOffered", offerId: 1, from: "r", to: "b", give: side({ tiles: [mud], cash: 30 }), get: side({ tiles: [north] }) },
        "Red offers Blue a trade: Mudbrook and $30 for North Station",
      ],
      [
        { type: "tradeOffered", offerId: 1, from: "r", to: "b", give: side({ tiles: [mud, north], cash: 5 }), get: side() },
        "Red offers Blue a trade: Mudbrook, North Station and $5 for nothing",
      ],
      [
        { type: "tradeOffered", offerId: 1, from: "r", to: "b", give: side({ jailCards: 1 }), get: side({ jailCards: 2 }) },
        "Red offers Blue a trade: a jail card for 2 jail cards",
      ],
      [
        { type: "tradeCountered", offerId: 2, replaces: 1, from: "b", to: "r", give: side({ cash: 10 }), get: side({ tiles: [mud] }) },
        "Blue answers with an offer of their own: $10 for Mudbrook",
      ],
      [
        { type: "tradeAccepted", offerId: 1, from: "r", to: "b", give: side({ tiles: [mud] }), get: side({ cash: 80 }) },
        "Blue accepted: Red gave Mudbrook and got $80",
      ],
      [{ type: "tradeDeclined", offerId: 1, from: "r", to: "b" }, "Blue turned down Red's offer"],
      [{ type: "tradeCancelled", offerId: 1, from: "r", to: "b" }, "Red withdrew the offer to Blue"],
      [
        { type: "tradeCancelled", offerId: 1, from: "r", to: "b", reason: "Red doesn't own Mudbrook" },
        "Red's offer to Blue was cancelled: Red doesn't own Mudbrook",
      ],
    ])("%j", (event, expected) => {
      expect(text(event)).toBe(expected);
    });

    it("leaves trade money to the tradeAccepted event", () => {
      expect(describeEvent({ type: "payment", from: "r", to: "b", amount: 30, reason: "trade" }, state)).toBeNull();
    });

    it("colours each entry by the player who acted", () => {
      const of = (event: GameEvent) => describeEvent(event, state)?.playerId;
      expect(of({ type: "tradeOffered", offerId: 1, from: "r", to: "b", give: side({ cash: 1 }), get: side() })).toBe("r");
      expect(of({ type: "tradeAccepted", offerId: 1, from: "r", to: "b", give: side({ cash: 1 }), get: side() })).toBe("b");
      expect(of({ type: "tradeDeclined", offerId: 1, from: "r", to: "b" })).toBe("b");
      expect(of({ type: "tradeCancelled", offerId: 1, from: "r", to: "b" })).toBe("r");
    });
  });
});
