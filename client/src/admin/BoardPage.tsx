/** The admin page's Board: what the tiles bring, the dice, and how games unfold, from the latest games. */
import { useState } from "react";
import { BOARD, isOwnable, plainTileName } from "@game/shared";
import type { BoardAnswer } from "../../../server/src/adminApi.js";
import { formatMoney } from "../game/format.js";
import { SET_COLORS } from "../themes/city/colors.js";
import { MapKey, TimeChart } from "./Charts.js";
import { FEW_GAMES, TOO_FEW } from "./FairPage.js";
import { Narrow } from "./GamesPage.js";
import { useHistory, type Asker } from "./live.js";
import { askedFor, type Narrowed } from "./narrowed.js";
import { many, percent, words, type Span } from "./numbers.js";
import { Card, Facts, Table } from "./parts.js";
import { NO_GAMES, Shown } from "./Period.js";
import { Square } from "./Square.js";
import { MEASURES, MEASURE_NAMES, diceWords, fairDice, fits, measured, said, shades, type Measure, type MeasureName } from "./tileNumbers.js";

/** The latest games of so many days are asked for: a year. */
const DAYS = 366;

export function BoardPage({ asker, narrowed, onNarrow }: { asker: Asker; narrowed: Narrowed; onNarrow: (narrowed: Narrowed) => void }) {
  const history = useHistory<BoardAnswer>(asker, "/admin/api/board", DAYS, askedFor(narrowed, 0));
  return (
    <>
      <Narrow narrowed={narrowed} onNarrow={onNarrow} games={history.answer?.games ?? null} />
      <Shown history={history} nothing={NO_GAMES}>
        {(answer) => (answer.games === 0 ? <p className="admin__card admin__none">No games like these were counted.</p> : <BoardNumbers answer={answer} />)}
      </Shown>
    </>
  );
}

const pick = <Name extends string>(names: ReadonlyArray<readonly [Name, string]>) =>
  names.map(([value, name]) => (
    <option key={value} value={value}>
      {name}
    </option>
  ));

export function BoardNumbers({ answer }: { answer: BoardAnswer }) {
  const [measure, setMeasure] = useState<MeasureName>("landed");
  const [chosen, setChosen] = useState(24);
  const { name, unit }: Measure = MEASURES[measure];
  const values = BOARD.map(({ index }) => measured(measure, answer, index));
  const shade = shades(values);
  const tile = BOARD[chosen]!;
  const { games, turns } = answer;
  return (
    <div className="admin__view">
      <Card size={6} title="The board" says={`${name}, ${unit}. The stronger the colour, the more.`}>
        <div className="admin__narrow">
          <label>
            Colour the board by
            <select value={measure} onChange={({ target }) => setMeasure(target.value as MeasureName)}>
              {pick(MEASURE_NAMES.map((one) => [one, MEASURES[one].name] as const))}
            </select>
          </label>
        </div>
        <Square
          says={`The board coloured by ${name.toLowerCase()}. The numbers are in the table of tiles.`}
          onPick={setChosen}
          cell={(index) => ({
            strip: setColor(index),
            back: shade[index] === null ? "transparent" : `var(--admin-map${shade[index]})`,
            chosen: index === chosen,
            says: [fits(measure, BOARD[index]!) ? `${name}: ${said(measure, values[index]!)} ${unit}` : "Nothing to count here"],
          })}
        >
          <h3>{plainTileName(chosen)}</h3>
          <p>{fits(measure, tile) ? `${said(measure, values[chosen]!)} ${unit}` : "Nothing to count here"}</p>
        </Square>
        <MapKey names={["Least", "", "", "", "Most"]} />
      </Card>
      <div className="admin__column">
        <Card title="One tile" says="Press a tile on the board, or pick it here">
          <div className="admin__narrow">
            <label>
              Tile
              <select value={String(chosen)} onChange={({ target }) => setChosen(Number(target.value))}>
                {pick(BOARD.map(({ index }) => [String(index), plainTileName(index)] as const))}
              </select>
            </label>
          </div>
          <dl className="admin__now">
            {isOwnable(tile) && <Row what="Price" is={formatMoney(tile.price)} />}
            {MEASURE_NAMES.filter((one) => fits(one, tile)).map((one) => (
              <Row key={one} what={`${MEASURES[one].name}, ${MEASURES[one].unit}`} is={said(one, measured(one, answer, chosen))} />
            ))}
          </dl>
        </Card>
      </div>
      <Card title="How games unfold" says="The rounds are those of the middle game: in half of the games it came sooner, in half later">
        <Facts
          facts={[
            { value: answer.firstSet === null ? "–" : `Round ${answer.firstSet}`, what: "First full colour set" },
            { value: answer.firstOut === null ? "–" : `Round ${answer.firstOut}`, what: "First player out" },
            { value: words(answer.rounds / games), what: "Rounds in a game, on average" },
            { value: (answer.trades / games).toFixed(1), what: "Trades agreed a game" },
            { value: answer.offers > 0 ? `${percent(answer.trades, answer.offers)}%` : "–", what: "Of offers were accepted" },
          ]}
        />
      </Card>
      <Card size={6} title="Dice" says={`${many(sum(answer.dice), "throw")} of two dice. ${diceWords(answer.dice)}`}>
        <TimeChart spans={throwsOf(answer.dice)} series={["Thrown"]} before="Fair dice" when="Total" about="How often each total of two dice came, in percent of all throws" unit={(share) => `${Math.round(share * 10) / 10}%`} />
      </Card>
      <Card size={6} title="Money in hand" says="The average player still in the game, at the start of each round">
        <TimeChart spans={moneyOf(answer.money)} series={["Money"]} when="Round" about="The average money in hand by round" unit={formatMoney} />
        {moneyOf(answer.money).length < answer.money.length && <p>{`Later rounds are left out: fewer than ${TOO_FEW} games came so far.`}</p>}
      </Card>
      <Card title="Every tile you can buy" says={`Ordered by ${name.toLowerCase()}`}>
        <Table heads={["Tile", "Price", ...columnsOf(measure).map((one) => MEASURES[one].name)]} rows={rowsOf(answer, measure)} />
      </Card>
      <p className="admin__foot admin__wide12">
        {`These come from ${many(games, "game")} with ${many(turns, "turn")}: the latest 1,000 that ended in the past year, also those everyone left before the end.${games < FEW_GAMES ? " That is few: differences can be chance." : ""} Compare tables of the same size: with more players, money moves faster.`}
      </p>
    </div>
  );
}

const Row = ({ what, is }: { what: string; is: string }) => (
  <div>
    <dt>{what}</dt>
    <dd>{is}</dd>
  </div>
);

const sum = (numbers: number[]) => numbers.reduce((all, one) => all + one, 0);
const setColor = (index: number): string | undefined => {
  const tile = BOARD[index]!;
  return tile.type === "property" ? SET_COLORS[tile.group] : undefined;
};

/** The table's columns: there is no room for all the measures, but the chosen one is always there. */
const columnsOf = (chosen: MeasureName): MeasureName[] => MEASURE_NAMES.filter((one) => one === chosen || !["bid", "built", "mortgaged"].includes(one));

/** The tiles somebody can own, the most first; those without a number last. */
export const rowsOf = (answer: BoardAnswer, by: MeasureName) =>
  BOARD.flatMap((tile) => (isOwnable(tile) ? [{ tile, value: measured(by, answer, tile.index) ?? -1 }] : []))
    .sort((a, b) => b.value - a.value)
    .map(({ tile }) => ({
      key: String(tile.index),
      cells: [
        <span className="admin__one">
          <i className="admin__dot" style={{ background: setColor(tile.index) ?? "var(--admin-rest)" }} />
          {plainTileName(tile.index)}
        </span>,
        formatMoney(tile.price),
        ...columnsOf(by).map((one) => (fits(one, tile) ? said(one, measured(one, answer, tile.index)) : "")),
      ],
    }));

/** Each total's share of all throws, in percent, beside that of fair dice. */
export function throwsOf(dice: number[]): Span[] {
  const share = (count: number) => (count / Math.max(1, sum(dice))) * 100;
  const fair = fairDice(dice);
  return dice.map((count, i) => ({ name: String(i + 2), short: String(i + 2), values: [share(count)], before: share(fair[i]!) }));
}

/** The rounds that enough games came to; all of them when there are too few games for that. */
export function moneyOf(money: BoardAnswer["money"]): Span[] {
  const enough = money.filter(({ games }) => games >= TOO_FEW);
  return (enough.length > 0 ? enough : money).map((round, i) => ({ name: String(i + 1), short: String(i + 1), values: [Math.round(round.money)], before: null }));
}
