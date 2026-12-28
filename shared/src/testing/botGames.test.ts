/** Whole games played by bots: they end with a winner, nobody is stuck, every action passes the game checker's checks. */
import { describe, expect, it } from "vitest";
import { BOT_STYLES, type BotPersonality } from "../bots/personality.js";
import { newGame } from "../testUtils.js";
import { botPromiseBroken, playBotGame } from "./botGames.js";

const fourBots = (skill: number): Record<string, BotPersonality> =>
  Object.fromEntries(BOT_STYLES.map((style, i) => [`p${i + 1}`, { style, skill }]));

// Whole games: 2 to 3 s each here, but on a busy computer they have taken over the usual 5 s.
describe("games played by bots", { timeout: 30_000 }, () => {
  it.each([
    ["standard rules", undefined],
    ["house rules", { holidayPot: true, collectRentInJail: false, doubleRentOnFullSet: false }],
    ["no auctions", { auctions: false }],
  ] as const)("four bots end with a winner, with every action checked (%s)", (name, settings) => {
    for (const skill of [0.6, 1.0]) {
      const result = playBotGame({ name, seed: `bot game ${name} ${skill}`, players: 4, bots: fourBots(skill), settings }, { check: true });
      expect(result.problems).toEqual([]);
      expect(result.fallbacks).toEqual([]);
      expect(result.winnerId).not.toBeNull();
      expect(["lastPlayer", "turnLimit"]).toContain(result.endedBy);
    }
  });

  it("a bot plays whole games against the game checker's players, every action checked", () => {
    let declined = 0;
    for (const style of BOT_STYLES) {
      const result = playBotGame({ name: "versus", seed: `bot versus ${style}`, players: 4, bots: { p2: { style, skill: 0.8 } } }, { check: true });
      expect(result.problems, style).toEqual([]);
      expect(result.winnerId).not.toBeNull();
      declined += result.botMoves.get("declineTrade") ?? 0;
    }
    expect(declined).toBeGreaterThan(0); // the players offered it trades, and it turned them down
  });

  it("two to six players, bots only", () => {
    for (let players = 2; players <= 6; players++) {
      const bots = Object.fromEntries(Array.from({ length: players }, (_, i) => [`p${i + 1}`, { style: BOT_STYLES[i % 4]!, skill: 0.8 }]));
      const result = playBotGame({ name: `${players} bots`, seed: `bots ${players}`, players, bots });
      expect(result.problems, `${players} players`).toEqual([]);
      expect(result.winnerId).not.toBeNull();
    }
  });
});

describe("the promises a bot's move is checked against", () => {
  it("catch a bankruptcy while it could still mortgage, the dearer tax, and spending into a rent it can't pay", () => {
    const game = newGame(3);
    game.properties[6] = { owner: "p1", buildings: 0, mortgaged: false };
    game.debts.push({ from: "p1", to: "p2", amount: 500, reason: "rent" });
    game.players[0]!.cash = 0;
    expect(botPromiseBroken(game, "p1", { type: "declareBankruptcy" })).toContain("could still sell or mortgage");
    expect(botPromiseBroken(newGame(3), "p1", { type: "declareBankruptcy" })).toContain("owing nothing");

    const taxed = newGame(3);
    taxed.turn.stage = { type: "awaitingTaxChoice", tileIndex: 4 };
    taxed.players[0]!.incomeThisRound = 500;
    expect(botPromiseBroken(taxed, "p1", { type: "payTaxFlat" })).toContain("Income Tax");
    expect(botPromiseBroken(taxed, "p1", { type: "payTaxPercent" })).toBeNull();

    const risky = newGame(3);
    risky.turn.stage = { type: "awaitingBuyDecision", tileIndex: 6 };
    risky.players[0]!.position = 6;
    risky.players[0]!.cash = 150;
    for (const index of [16, 18, 19]) risky.properties[index] = { owner: "p2", buildings: 5, mortgaged: false };
    expect(botPromiseBroken(risky, "p1", { type: "buy" })).toContain("rent it could land on next");
  });
});
