/** The page Board: what it says of tiles, dice and money, from sums known by hand. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOARD, isOwnable, plainTileName } from "@game/shared";
import { TILE_NUMBERS, type BoardAnswer, type TileNumber } from "../../../server/src/adminApi.js";
import { BoardNumbers, moneyOf, rowsOf, throwsOf } from "./BoardPage.js";
import { MEASURE_NAMES, THROWS_NEEDED, diceWords, fairDice, fits, measured, said, shades, type MeasureName } from "./tileNumbers.js";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** A property for $60, another of its set, and a tile nobody can buy. */
const [TILE, OTHER, START] = [1, 3, 0];
const STATION = BOARD.find(({ type }) => type === "station")!.index;

function answer(numbers: Record<number, Partial<Record<TileNumber, number>>> = {}, more: Partial<BoardAnswer> = {}): BoardAnswer {
  return {
    since: "2026-12-01", games: 200, turns: 8000, rounds: 5000, offers: 400, trades: 100, firstSet: 9, firstOut: 24,
    tiles: BOARD.map(({ index }) => TILE_NUMBERS.map((what) => numbers[index]?.[what] ?? 0)),
    dice: fairDice(Array(11).fill(360)).map(Math.round), money: [], ...more,
  };
}

describe("what a tile brings", () => {
  const all = answer({ [TILE]: { landed: 400, offered: 50, bought: 40, auctioned: 10, sold: 5, bids: 270, rent: 3000, visits: 120, built: 300, mortgaged: 50, knockedOut: 4, spent: 4000 } });
  const says = (index: number) => Object.fromEntries(MEASURE_NAMES.map((name) => [name, said(name, measured(name, all, index))]));

  it("is each sum against what it happened in", () => {
    expect(says(TILE)).toEqual({ landed: "5.0", rent: "$15", visit: "$25", back: "$0.75", bought: "80%", bid: "90%", built: "1.5", mortgaged: "0.25", knockedOut: "2" });
  });

  it("isn't known where nothing happened, rather than 0", () => {
    expect(says(OTHER)).toMatchObject({ landed: "0.0", rent: "$0", visit: "–", back: "–", bought: "–", bid: "–" });
  });

  it("has only the numbers its kind can have", () => {
    const of = (index: number) => MEASURE_NAMES.filter((name) => fits(name, BOARD[index]!));
    expect(of(START)).toEqual(["landed"]);
    expect(of(STATION)).toEqual(MEASURE_NAMES.filter((name) => name !== "built"));
    expect(of(TILE)).toEqual(MEASURE_NAMES);
    expect(measured("rent", all, START)).toBeNull();
  });

  it("is coloured from the least of the board to the most", () => {
    expect(shades([0, 1, 2.4, 5, 10, null])).toEqual([0, 0, 1, 2, 4, null]);
    expect(shades([10, 11, 20])).toEqual([0, 0, 4]);
    expect(shades([3, 3, null])).toEqual([0, 0, null]);
  });
});

describe("the dice", () => {
  it("are compared with what fair dice give for as many throws", () => {
    expect(fairDice([36, ...Array(10).fill(0)])).toEqual([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]);
    expect(throwsOf([36, ...Array(10).fill(0)])[5]).toMatchObject({ name: "7", values: [0], before: (6 / 36) * 100 });
  });

  it("are called fair unless chance hardly ever goes that far, and not judged on few throws", () => {
    const fair = fairDice(Array(11).fill(400));
    expect(diceWords(fair)).toContain("As fair dice fall");
    // 7 comes a third more often.
    expect(diceWords(fair.map((count, i) => (i === 5 ? count * 1.33 : count)))).toContain("Further from fair dice");
    expect(diceWords([THROWS_NEEDED - 1, ...Array(10).fill(0)])).toContain("Too few throws");
    expect(diceWords([THROWS_NEEDED, ...Array(10).fill(0)])).toContain("Further from fair dice");
  });
});

describe("the page", () => {
  const all = answer({ [TILE]: { landed: 100, rent: 500 }, [OTHER]: { landed: 300, rent: 100 }, [START]: { landed: 900 } });

  it("colours the board, tells the chosen tile's numbers, and how games unfold", () => {
    const html = renderToStaticMarkup(<BoardNumbers answer={all} />);
    const tips = [...html.matchAll(/data-tip="([^"]+)"/g)].map(([, tip]) => tip!);
    expect(tips[OTHER]).toBe(`${plainTileName(OTHER)}\nLandings: 3.8 per 100 turns`);
    expect(html).toContain(`admin__tile--chosen" style="grid-area`);
    const shown = text(html);
    expect(shown).toContain("Round 9 First full colour set Round 24 First player out 25 Rounds in a game, on average 0.5 Trades agreed a game 25% Of offers were accepted");
    expect(shown).toContain("These come from 200 games with 8,000 turns");
    expect(shown).not.toContain("That is few");
    expect(text(renderToStaticMarkup(<BoardNumbers answer={{ ...all, games: 99, firstOut: null }} />))).toMatch(/– First player out.*That is few/);
  });

  it("lists every tile that can be bought, the most of the chosen number first", () => {
    const order = (by: MeasureName) => rowsOf(all, by).map(({ key }) => Number(key));
    expect(order("landed")).toHaveLength(BOARD.filter(isOwnable).length);
    expect(order("landed").slice(0, 2)).toEqual([OTHER, TILE]);
    expect(order("rent").slice(0, 2)).toEqual([TILE, OTHER]);
    expect(rowsOf(all, "built")[0]!.cells).toHaveLength(rowsOf(all, "rent")[0]!.cells.length + 1);
    // Stations have no houses: after every property, also one without any.
    expect(BOARD[order("built").at(-1)!]!.type).not.toBe("property");
  });

  it("shows money by round only as far as enough games came", () => {
    const money = [{ money: 1500, games: 40 }, { money: 900.4, games: 10 }, { money: 5000, games: 9 }];
    expect(moneyOf(money).map(({ name, values }) => [name, values[0]])).toEqual([["1", 1500], ["2", 900]]);
    expect(moneyOf(money.slice(2))).toHaveLength(1);
    const shown = text(renderToStaticMarkup(<BoardNumbers answer={{ ...all, money }} />));
    expect(shown).toContain("2 $900 1 $1,500 Later rounds are left out: fewer than 10 games came so far.");
  });
});
