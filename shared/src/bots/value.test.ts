/** What tiles are worth to a player, the rent it can see coming, and the money it could raise. */
import { describe, expect, it } from "vitest";
import { HOTEL, groupTiles } from "../board.js";
import { giveSet, newGame } from "../testUtils.js";
import { MAX_SKILL, MIN_SKILL, BOT_STYLES, STYLES, mistakeChance, randomPersonality } from "./personality.js";
import { boardDanger, raisableMoney, rentAhead, setsCompletedBy, setStanding, tileValue, tradeGain } from "./value.js";

const side = (cash = 0, tiles: number[] = [], jailCards = 0) => ({ cash, tiles, jailCards });

const MUDBROOK = 1; // brown, $60
const CLAYTON_ROW = 3; // brown, $70
const NORTH_STATION = 5;
const EAST_STATION = 15;
const SEABREEZE = 6; // light blue, $100
const CORAL_BAY = 8; // light blue, $110
const LAGOON_STREET = 9; // light blue, $120
const POWER_COMPANY = 12;
const ORANGE = groupTiles("orange");
const own = (game: ReturnType<typeof newGame>, owner: string, ...indexes: number[]) => {
  for (const index of indexes) game.properties[index] = { owner, buildings: 0, mortgaged: false };
};

describe("what a tile is worth to a player", () => {
  it("is about twice its price when it completes their set", () => {
    const game = newGame(3);
    own(game, "p1", MUDBROOK);
    expect(tileValue(game, "p1", CLAYTON_ROW)).toBe(Math.round(70 * 2.2));
  });

  it("is more when it stops another player completing theirs, or starts a set of its own", () => {
    const game = newGame(3);
    own(game, "p2", SEABREEZE, CORAL_BAY);
    expect(tileValue(game, "p1", LAGOON_STREET)).toBe(Math.round(120 * 1.7));
    expect(tileValue(game, "p1", MUDBROOK)).toBe(Math.round(60 * 1.2));
  });

  it("is less in a set already split between others: there is nothing to block", () => {
    const game = newGame(3);
    own(game, "p2", SEABREEZE);
    own(game, "p3", CORAL_BAY);
    expect(tileValue(game, "p1", LAGOON_STREET)).toBeLessThan(120);
    own(game, "p1", LAGOON_STREET);
    expect(tileValue(game, "p1", LAGOON_STREET)).toBeLessThan(120);
    // Held by one other player only, the same tile blocks their set.
    own(game, "p2", CORAL_BAY);
    expect(tileValue(game, "p1", LAGOON_STREET)).toBe(Math.round(120 * 1.7));
  });

  it("counts stations and utilities by how many the player has", () => {
    const game = newGame(3);
    expect(tileValue(game, "p1", NORTH_STATION)).toBe(200);
    own(game, "p1", EAST_STATION);
    expect(tileValue(game, "p1", NORTH_STATION)).toBe(260);
    expect(tileValue(game, "p1", POWER_COMPANY)).toBeLessThan(150);
  });

  it("is seen as if the tile were still to be had, whoever holds it", () => {
    const game = newGame(3);
    own(game, "p1", MUDBROOK, CLAYTON_ROW);
    expect(tileValue(game, "p1", CLAYTON_ROW)).toBe(Math.round(70 * 2.2));
  });

  it("reads a set's standing", () => {
    const game = newGame(3);
    own(game, "p1", SEABREEZE);
    own(game, "p2", CORAL_BAY);
    const standing = setStanding(game, "p1", "lightBlue");
    expect([standing.size, standing.mine, standing.free, standing.others.get("p2")]).toEqual([3, 1, 1, 1]);
  });
});

describe("the rent a player can see coming", () => {
  it("is the worst and the average rent of the tiles 2 to 12 ahead", () => {
    const game = newGame(3);
    giveSet(game, "p2", ORANGE);
    game.properties[ORANGE[0]!]!.buildings = HOTEL; // Amber Hill, $950, 16 tiles from Start
    game.players[0]!.position = 10; // 6 short of it: a roll of 6, 5 chances in 36
    const ahead = rentAhead(game, "p1");
    expect(ahead.worst).toBe(950);
    expect(ahead.expected).toBeGreaterThanOrEqual(Math.round((950 * 5) / 36));
    expect(rentAhead(game, "p2").worst).toBe(0); // its own tiles cost it nothing
  });

  it("leaves out rent that can't be charged", () => {
    const game = newGame(3);
    giveSet(game, "p2", ORANGE);
    for (const index of ORANGE) game.properties[index]!.mortgaged = true;
    game.players[0]!.position = 10;
    expect(rentAhead(game, "p1").worst).toBe(0);
  });
});

describe("the money a player could raise", () => {
  it("is every building sold back and every tile mortgaged", () => {
    const game = newGame(3);
    giveSet(game, "p1", ORANGE);
    for (const index of ORANGE) game.properties[index]!.buildings = 2; // houses at $100: $50 back each
    own(game, "p1", NORTH_STATION);
    const mortgages = (180 + 190 + 200) / 2 + 100;
    expect(raisableMoney(game, "p1")).toBe(6 * 50 + mortgages);
    game.properties[NORTH_STATION]!.mortgaged = true;
    expect(raisableMoney(game, "p1")).toBe(6 * 50 + mortgages - 100);
  });

  it("reads how dangerous the board is", () => {
    const game = newGame(3);
    expect(boardDanger(game, "p1")).toEqual({ bought: 0, othersBuilt: false });
    giveSet(game, "p2", ORANGE);
    game.properties[ORANGE[1]!]!.buildings = 1;
    expect(boardDanger(game, "p1").othersBuilt).toBe(true);
    expect(boardDanger(game, "p2").othersBuilt).toBe(false);
  });
});

describe("personalities", () => {
  it("make mistakes from 2 % of choices at skill 1.0 to 8 % at 0.6", () => {
    expect(mistakeChance(MAX_SKILL)).toBeCloseTo(0.02);
    expect(mistakeChance(MIN_SKILL)).toBeCloseTo(0.08);
    expect(mistakeChance(0.8)).toBeCloseTo(0.05);
    expect(mistakeChance(2)).toBeCloseTo(0.02);
    expect(mistakeChance(0)).toBeCloseTo(0.08);
  });

  it("are picked at random: every style, skills from 0.6 to 1.0", () => {
    let n = 0;
    const random = () => ((n = (n * 16807 + 11) % 2147483647) / 2147483647);
    const picked = Array.from({ length: 400 }, () => randomPersonality(random));
    expect(new Set(picked.map((p) => p.style))).toEqual(new Set(BOT_STYLES));
    expect(picked.every((p) => p.skill >= MIN_SKILL && p.skill <= MAX_SKILL)).toBe(true);
  });

  it("keep the order of the plan: careful keeps the most money, bold the least and bids highest", () => {
    expect(STYLES.careful.buyReserve).toBeGreaterThan(STYLES.steady.buyReserve);
    expect(STYLES.steady.buyReserve).toBeGreaterThan(STYLES.trader.buyReserve);
    expect(STYLES.trader.buyReserve).toBeGreaterThan(STYLES.bold.buyReserve);
    expect(STYLES.bold.bidFactor).toBe(Math.max(...BOT_STYLES.map((s) => STYLES[s].bidFactor)));
    expect(STYLES.careful.jail).toBe("stayLate");
  });
});

describe("what a trade is worth to a player", () => {
  it("counts cash and jail cards at face value, and is zero for the other side's loss mirrored", () => {
    const game = newGame(3);
    expect(tradeGain(game, "p1", "p1", "p2", side(0), side(100))).toBe(100);
    expect(tradeGain(game, "p2", "p1", "p2", side(0), side(100))).toBe(-100);
    expect(tradeGain(game, "p1", "p1", "p2", side(30, [], 1), side(0))).toBe(-30 - 50);
  });

  it("values a tile by what it does in their hands: far more when it completes their set", () => {
    const game = newGame(3);
    own(game, "p1", MUDBROOK);
    own(game, "p2", CLAYTON_ROW, SEABREEZE);
    // Mudbrook alone is a block on p2's Clayton Row; with Clayton Row it is a whole set.
    const gainSet = tradeGain(game, "p1", "p1", "p2", side(0), side(0, [CLAYTON_ROW]));
    const gainOther = tradeGain(game, "p1", "p1", "p2", side(0), side(0, [SEABREEZE]));
    expect(gainSet).toBeGreaterThan(Math.round(70 * 2.2));
    expect(gainSet).toBeGreaterThan(gainOther * 1.5);
  });

  it("is a loss for whoever hands over a block, and a gain for who completes a set", () => {
    const game = newGame(3);
    own(game, "p1", MUDBROOK);
    own(game, "p2", CLAYTON_ROW);
    // p1 pays $100 for Clayton Row: good for p1; p2 gets $100 for a $70 tile and loses the block.
    expect(tradeGain(game, "p1", "p1", "p2", side(100), side(0, [CLAYTON_ROW]))).toBeGreaterThan(50);
    expect(tradeGain(game, "p2", "p1", "p2", side(100), side(0, [CLAYTON_ROW]))).toBeLessThan(
      100 - 70,
    );
  });

  it("finds the sets a trade completes", () => {
    const game = newGame(3);
    own(game, "p1", MUDBROOK);
    own(game, "p2", CLAYTON_ROW);
    expect(setsCompletedBy(game, "p1", "p1", "p2", side(), side(0, [CLAYTON_ROW]))).toEqual(["brown"]);
    expect(setsCompletedBy(game, "p2", "p1", "p2", side(), side(0, [CLAYTON_ROW]))).toEqual([]);
    expect(setsCompletedBy(game, "p2", "p1", "p2", side(0, [MUDBROOK]), side())).toEqual(["brown"]);
  });
});
