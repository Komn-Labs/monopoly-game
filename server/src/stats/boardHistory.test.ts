/** The board's sums, from whole games whose events are known. */
import { beforeEach, describe, expect, it } from "vitest";
import { BOARD, type GameEvent } from "@game/shared";
import { TILE_NUMBERS, type BoardAnswer, type TileNumber } from "../adminApi.js";
import { botGame } from "../testing/botPlay.js";
import { NodeStatsDatabase } from "../testing/statsDatabase.js";
import { GAMES_ADDED } from "./boardHistory.js";
import { history } from "./history.js";
import { retell, type Happened } from "./retell.js";
import type { Value } from "./stats.js";
import { TABLES } from "./tables.js";

const NOW = Date.parse("2026-12-28T18:00:00Z");
const DAY = 86_400_000;
let database: NodeStatsDatabase;
let made = 0;

function keep(happened: Partial<Happened> | null, more: Record<string, Value> = {}): void {
  const { firstSet = null, firstOut = null, money = [], dice = [], tiles = [], turns = 0, rounds = 0, offers = 0, trades = 0 } = happened ?? {};
  const row: Record<string, Value> = {
    id: `g${++made}`, started_at: NOW - DAY, public: 1, players: 2, bots: 0, countries: "[]", characters: "[]", settings: "{}", version: "v1", ended_at: NOW, ending: happened ? "winner" : "lost",
    ...(happened && { turns, rounds, offers, trades, first_set: firstSet, first_out: firstOut, money: JSON.stringify(money), dice: JSON.stringify(dice), tiles: JSON.stringify(tiles) }), ...more,
  };
  const columns = Object.keys(row);
  database.sqlite.prepare(`INSERT INTO games (${columns.join()}) VALUES (${columns.map(() => "?").join()})`).run(...Object.values(row));
}

beforeEach(async () => {
  database = new NodeStatsDatabase();
  await database.write(TABLES.flat().map((sql) => [sql] as const));
});

const ask = async (asked: Record<string, string> = {}): Promise<BoardAnswer> => {
  const { status, body } = await history(database, "/admin/api/board", new URLSearchParams({ days: "366", ...asked }), NOW);
  expect(status).toBe(200);
  return body as BoardAnswer;
};

describe("the board's sums", () => {
  it("are nothing before the first game was counted: a lost one has no numbers", async () => {
    keep(null);
    const answer = await ask();
    expect(answer).toMatchObject({ since: null, games: 0, turns: 0, firstSet: null, firstOut: null, money: [] });
    expect(answer.tiles).toEqual(BOARD.map(() => TILE_NUMBERS.map(() => 0)));
    expect(answer.dice).toEqual(Array(11).fill(0));
  });

  it("equal the events the engine gave in those games, tile by tile", async () => {
    const games = [botGame("board one", 2, 0), botGame("board two", 1, 2), botGame("board three", 3, 1)];
    for (const { start, moves } of games) {
      const telling = retell(start, moves);
      let next = telling.next();
      while (!next.done) next = telling.next();
      keep(next.value);
    }
    keep(null);
    const answer = await ask();
    const events = games.flatMap(({ steps }) => steps.flatMap((step) => step.events));
    const all = <T extends GameEvent["type"]>(type: T) => events.filter((event): event is Extract<GameEvent, { type: T }> => event.type === type);
    const sum = (amounts: number[]) => amounts.reduce((a, b) => a + b, 0);
    expect(answer).toMatchObject({ since: "2026-12-27", games: 3, offers: all("tradeOffered").length + all("tradeCountered").length, trades: all("tradeAccepted").length });
    expect(answer.turns).toBe(all("turnStarted").length + 3);
    const at = (index: number, what: TileNumber) => answer.tiles[index]![TILE_NUMBERS.indexOf(what)];
    for (const { index } of BOARD) {
      const here = <E extends { tileIndex?: number }>(list: E[]) => list.filter(({ tileIndex }) => tileIndex === index);
      expect(at(index, "landed")).toBe(all("moved").filter(({ to }) => to === index).length);
      expect(at(index, "rent")).toBe(sum(here(all("payment")).filter(({ reason }) => reason === "rent").map(({ amount }) => amount)));
      expect(at(index, "bought")).toBe(here(all("bought")).length);
      expect(at(index, "bids")).toBe(sum(here(all("auctionWon")).map(({ price }) => price)));
      expect(at(index, "built")).toBe(here(all("built")).length);
    }
    expect(answer.dice).toEqual(Array.from({ length: 11 }, (_, i) => all("diceRolled").filter(({ dice }) => dice[0] + dice[1] === i + 2).length));
    expect(sum(answer.dice)).toBeGreaterThan(50);
  });

  it("give the average money by round, of the games that came so far, and the middle game's first set and first player out", async () => {
    keep({ money: [1500, 1000], firstSet: 4, firstOut: 30 });
    keep({ money: [1500, 500, 200], firstSet: 9 });
    keep({ money: [1500], firstSet: 20 });
    keep({ money: [1500] });
    const { money, firstSet, firstOut } = await ask();
    expect(money).toEqual([{ money: 1500, games: 4 }, { money: 750, games: 2 }, { money: 200, games: 1 }]);
    expect({ firstSet, firstOut }).toEqual({ firstSet: 9, firstOut: 30 });
  });

  it("are of the games asked for: by the number at the table, and not older than the days", async () => {
    keep({ rounds: 5 }, { players: 2, bots: 0 });
    keep({ rounds: 7 }, { players: 1, bots: 3 });
    keep({ rounds: 100 }, { started_at: NOW - 400 * DAY });
    expect((await ask()).rounds).toBe(12);
    expect(await ask({ table: "4" })).toMatchObject({ games: 1, rounds: 7 });
    expect(await ask({ table: "3" })).toMatchObject({ games: 0, since: "2025-11-23" });
  });

  it("are of the latest games only, and quick with as many as there can be", async () => {
    const tiles = BOARD.map(() => TILE_NUMBERS.map(() => 1));
    database.sqlite.exec("BEGIN");
    keep({ tiles }, { started_at: NOW - 9 * DAY, rounds: 1_000_000 });
    for (let i = 0; i < GAMES_ADDED; i++) keep({ tiles, dice: Array(11).fill(1), money: Array(40).fill(1000) });
    database.sqlite.exec("COMMIT");
    const began = Date.now();
    const answer = await ask();
    const took = Date.now() - began;
    expect(answer).toMatchObject({ games: GAMES_ADDED, rounds: 0 });
    expect(answer.tiles).toEqual(BOARD.map(() => TILE_NUMBERS.map(() => GAMES_ADDED)));
    // About 0.2 s here; the database gives up after 30 s.
    expect(took).toBeLessThan(5000);
  });
});
