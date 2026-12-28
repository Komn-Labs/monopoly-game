/** A game told again from its moves must say what the engine said while it was played. */
import { describe, expect, it } from "vitest";
import { BOARD, ownsWholeGroup, type GameEvent } from "@game/shared";
import { TILE_NUMBERS, type TileNumber } from "../adminApi.js";
import { botGame } from "../testing/botPlay.js";
import { MOVES_AT_ONCE, ROUNDS_KEPT, retell, type Happened } from "./retell.js";

function told({ start, moves }: Pick<ReturnType<typeof botGame>, "start" | "moves">): { happened: Happened; pauses: number } {
  const telling = retell(start, moves);
  for (let pauses = 0; ; pauses++) {
    const next = telling.next();
    if (next.done) return { happened: next.value, pauses };
  }
}

const tile = (happened: Happened, index: number, what: TileNumber) => happened.tiles[index]![TILE_NUMBERS.indexOf(what)]!;
const total = (happened: Happened, what: TileNumber) => happened.tiles.reduce((sum, _, index) => sum + tile(happened, index, what), 0);

describe("a finished game", () => {
  const games = [botGame("one", 2, 0), botGame("two", 1, 3), botGame("three", 4, 1, { settings: { holidayPot: true } })];

  it("has the numbers of the events the engine gave during play", () => {
    for (const game of games) {
      const { happened } = told(game);
      const events = game.steps.flatMap((step) => step.events);
      const all = <T extends GameEvent["type"]>(type: T) => events.filter((event): event is Extract<GameEvent, { type: T }> => event.type === type);
      const sum = (amounts: number[]) => amounts.reduce((a, b) => a + b, 0);
      expect(game.end.status).toBe("finished");
      expect(happened.turns).toBe(all("turnStarted").length + 1);
      expect(happened.houses).toBe(all("built").length);
      expect(happened.auctions).toBe(all("auctionStarted").length);
      expect(happened.jail).toBe(all("wentToJail").length);
      expect(happened.offers).toBe(all("tradeOffered").length + all("tradeCountered").length);
      expect(happened.trades).toBe(all("tradeAccepted").length);
      expect(sum(happened.dice)).toBe(all("diceRolled").length);
      expect(happened.dice[5]).toBe(all("diceRolled").filter(({ dice }) => dice[0] + dice[1] === 7).length);
      expect(total(happened, "landed")).toBe(all("moved").length);
      expect(total(happened, "bought")).toBe(all("bought").length);
      expect(total(happened, "offered")).toBe(all("bought").length + all("declined").length);
      expect(total(happened, "auctioned")).toBe(happened.auctions);
      expect(total(happened, "sold")).toBe(all("auctionWon").length);
      expect(total(happened, "bids")).toBe(sum(all("auctionWon").map(({ price }) => price)));
      expect(total(happened, "built")).toBe(happened.houses);
      expect(total(happened, "mortgaged")).toBe(all("mortgaged").length);
      const rents = all("payment").filter(({ reason }) => reason === "rent");
      expect(total(happened, "rent")).toBe(sum(rents.map(({ amount }) => amount)));
      const visits = game.steps.filter(({ events }) => events.some((event) => (event.type === "payment" && event.reason === "rent" && !event.debt) || (event.type === "debtOwed" && event.reason === "rent"))).length;
      expect(total(happened, "visits")).toBe(visits);
      expect(total(happened, "spent")).toBe(sum(all("bought").map(({ price }) => price)) + total(happened, "bids") + sum(all("built").map(({ cost }) => cost)));
      // And tile by tile.
      for (const { index } of BOARD) {
        expect(tile(happened, index, "landed")).toBe(all("moved").filter(({ to }) => to === index).length);
        expect(tile(happened, index, "rent")).toBe(sum(rents.filter(({ tileIndex }) => tileIndex === index).map(({ amount }) => amount)));
      }
      expect(total(happened, "knockedOut")).toBe(all("wentBankrupt").filter(({ creditorId }) => creditorId).length);
    }
  });

  it("knows the rounds: of the first whole set, of the first player out, and the money at each", () => {
    for (const game of games) {
      const { happened } = told(game);
      let round = 1;
      let [set, out]: Array<number | null> = [null, null];
      for (const { before, events, after } of game.steps) {
        if (set === null && BOARD.some(({ index }) => after.players.some(({ id }) => ownsWholeGroup(after, id, index)))) set = round;
        if (out === null && events.some(({ type }) => type === "wentBankrupt")) out = round;
        if (after.turn.number > before.turn.number && after.currentPlayerIndex <= before.currentPlayerIndex) round++;
      }
      expect([happened.rounds, happened.firstSet, happened.firstOut]).toEqual([round, set, out]);
      expect(happened.money).toHaveLength(Math.min(round, ROUNDS_KEPT));
      expect(happened.money[0]).toBe(1500);
    }
  });

  it("names the set that brought the winner the most", () => {
    const sets = games.map((game) => {
      const { happened } = told(game);
      const rents: Record<string, number> = {};
      for (const { before, events } of game.steps) {
        for (const event of events) {
          if (event.type !== "payment" || event.reason !== "rent" || event.to !== game.end.winnerId) continue;
          const at = BOARD[event.tileIndex!]!;
          if (at.type === "property" && ownsWholeGroup(before, event.to, at.index)) rents[at.group] = (rents[at.group] ?? 0) + event.amount;
        }
      }
      const [best = null] = Object.keys(rents).sort((a, b) => rents[b]! - rents[a]!);
      expect(happened.winnerSet).toBe(best);
      return best;
    });
    expect(sets.some((set) => set !== null)).toBe(true);
  });

  it("blames no tile for a player who went bankrupt to the bank", () => {
    const game = botGame("bank 6", 4, 0);
    const bankrupt = game.steps.flatMap(({ events }) => events).filter((event) => event.type === "wentBankrupt");
    const toBank = bankrupt.filter(({ creditorId }) => !creditorId).length;
    expect(toBank).toBeGreaterThan(0);
    expect(total(told(game).happened, "knockedOut")).toBe(bankrupt.length - toBank);
  });

  it("is told in parts", () => {
    const longest = games.reduce((a, b) => (a.moves.length > b.moves.length ? a : b));
    expect(longest.moves.length).toBeGreaterThan(MOVES_AT_ONCE);
    expect(told(longest).pauses).toBe(Math.floor(longest.moves.length / MOVES_AT_ONCE));
  });

  it("stays small", () => {
    for (const game of games) expect(JSON.stringify(told(game).happened).length).toBeLessThan(6000);
  });
});

describe("a game that didn't end", () => {
  it("has its numbers so far, and no winner's set", () => {
    const { happened } = told(botGame("short", 3, 0, { most: 60 }));
    expect(happened.turns).toBeGreaterThan(3);
    expect(happened.winnerSet).toBeNull();
  });

  it("says who was taken out, and in which round", () => {
    const { start, moves, end } = botGame("removed", 3, 0, { most: 60 });
    const out = { seq: moves.length + 1, playerId: "server", action: { type: "removePlayer", playerId: end.players[0]!.id, reason: "idle" }, random: 1 } as const;
    const before = told({ start, moves }).happened;
    const { happened } = told({ start, moves: [...moves, out] });
    expect(happened.removals).toEqual([["idle", before.rounds]]);
    expect(happened.firstOut).toBe(before.firstOut ?? before.rounds);
  });
});
