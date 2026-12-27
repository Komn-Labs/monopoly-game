/** What the records say of the board (docs/ADMIN.md, section 7: Board): sums over the latest games that were counted. The database adds them up, not the Worker. */
import { TILE_NUMBERS, type BoardAnswer } from "../adminApi.js";
import { narrowed } from "./gamesHistory.js";
import { startOf, type Period } from "./history.js";
import type { StatsDatabase } from "./stats.js";

/** The most games added up: each has 480 numbers of tiles alone. */
export const GAMES_ADDED = 1000;

const TILES = 40;

export async function boardHistory(database: StatsDatabase, period: Period, asked: URLSearchParams): Promise<BoardAnswer> {
  // A game that is lost, or still played, has no numbers.
  const chosen = `WITH chosen AS (SELECT * FROM games WHERE started_at >= ? AND tiles IS NOT NULL${narrowed(asked)} ORDER BY started_at DESC LIMIT ${GAMES_ADDED})`;
  const read = (rest: string) => database.read(`${chosen} ${rest}`, startOf(period.from));
  const middle = (what: "first_set" | "first_out") => read(`SELECT ${what} AS round FROM chosen WHERE ${what} IS NOT NULL ORDER BY 1 LIMIT 1 OFFSET (SELECT count(${what}) / 2 FROM chosen)`);

  const [[sums], tiles, dice, money, [set], [out], [first]] = await Promise.all([
    read("SELECT count(*) AS games, sum(turns) AS turns, sum(rounds) AS rounds, sum(offers) AS offers, sum(trades) AS trades FROM chosen"),
    read("SELECT tile.key AS tile, number.key AS number, sum(number.value) AS sum FROM chosen, json_each(chosen.tiles) AS tile, json_each(tile.value) AS number GROUP BY 1, 2"),
    read("SELECT total.key AS total, sum(total.value) AS sum FROM chosen, json_each(chosen.dice) AS total GROUP BY 1"),
    read("SELECT hand.key AS round, avg(hand.value) AS money, count(*) AS games FROM chosen, json_each(chosen.money) AS hand GROUP BY 1 ORDER BY 1"),
    middle("first_set"),
    middle("first_out"),
    database.read("SELECT date(min(started_at) / 1000, 'unixepoch') AS day FROM games WHERE tiles IS NOT NULL"),
  ]);

  const answer: BoardAnswer = {
    since: first?.day == null ? null : String(first.day),
    games: Number(sums?.games ?? 0),
    turns: Number(sums?.turns ?? 0),
    rounds: Number(sums?.rounds ?? 0),
    offers: Number(sums?.offers ?? 0),
    trades: Number(sums?.trades ?? 0),
    firstSet: set?.round == null ? null : Number(set.round),
    firstOut: out?.round == null ? null : Number(out.round),
    tiles: Array.from({ length: TILES }, () => TILE_NUMBERS.map(() => 0)),
    dice: Array<number>(11).fill(0),
    money: money.map(({ money, games }) => ({ money: Number(money), games: Number(games) })),
  };
  for (const { tile, number, sum } of tiles) {
    const numbers = answer.tiles[Number(tile)];
    if (numbers && Number(number) < numbers.length) numbers[Number(number)] = Number(sum);
  }
  for (const { total, sum } of dice) answer.dice[Number(total)] = Number(sum);
  return answer;
}
