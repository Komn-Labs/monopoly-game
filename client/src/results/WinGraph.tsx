import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { GameState } from "@game/shared";
import { usePageShape, type PageShape } from "../game/usePhoneLayout.js";
import { chanceLines, labelRows, nearestPoint, percent, type ChanceLine } from "./resultsInfo.js";

/** The drawing's size. It is scaled to the page's width, words too: a narrow page gets a narrow drawing. */
const SIZE: Record<PageShape, { width: number; height: number }> = {
  wide: { width: 720, height: 300 },
  upright: { width: 340, height: 260 },
  sideways: { width: 560, height: 240 },
};
/** On a phone, names at the ends of the lines go in two rows at most: more would cover the lines. The legend has them all. */
const PHONE_ROWS = 2;
const LEFT = 44;
const RIGHT = 16;
const TOP = 24;
const BOTTOM = 34;

/** A short piece of a player's line, for the legend. */
function Key({ line }: { line: ChanceLine }) {
  return (
    <svg className="graph__key" width="28" height="8" aria-hidden>
      <line x1="1" y1="4" x2="27" y2="4" stroke={line.color} strokeWidth="3" strokeDasharray={line.dash} />
    </svg>
  );
}

/**
 * Each player's estimated chance of winning, turn by turn. Pointing, tapping or
 * the arrow keys pick a turn, whose numbers show in the legend. A name is
 * also written where its line ends, lines differ by
 * pattern as well as colour, and a table gives the same numbers.
 */
export function WinGraph({ state }: { state: GameState }) {
  const lines = chanceLines(state);
  const shape = usePageShape();
  const { width: WIDTH, height: HEIGHT } = SIZE[shape];
  const [picked, setPicked] = useState(state.history.length - 1);
  const lastTurn = Math.max(state.history.at(-1)?.turn ?? 1, 2);
  const x = (turn: number) => LEFT + ((turn - 1) / (lastTurn - 1)) * (WIDTH - LEFT - RIGHT);
  const y = (chance: number) => TOP + (1 - chance) * (HEIGHT - TOP - BOTTOM);
  const turnOf = (i: number) => state.history[i]!.turn;
  const point = Math.min(picked, state.history.length - 1);
  const ticks = [...new Set([1, Math.round((lastTurn + 1) / 2), lastTurn])];

  // Where each line ends; the winner's is at the top, the others at 0%.
  const ends = lines.map((line) => {
    const last = line.chances.length - 1;
    const width = line.name.length * 7 + 10;
    // A name sits to the left of its end, but never past the axis.
    return { line, width, at: x(turnOf(last)), x: Math.max(x(turnOf(last)), LEFT + width), y: y(line.chances[last] ?? 0) };
  });
  const out = ends.filter((end) => end.y > y(0.5));
  const rows = labelRows(out);
  const rowOf = (end: (typeof ends)[number]) => rows[out.indexOf(end)] ?? 0;
  const named = (end: (typeof ends)[number]) => shape === "wide" || rowOf(end) < PHONE_ROWS;

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    setPicked(nearestPoint(state, 1 + ((at - LEFT) / (WIDTH - LEFT - RIGHT)) * (lastTurn - 1)));
  };
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(state.history.length - 1, point + step)));
  };

  return (
    <div className="graph">
      <p className="graph__readout" aria-live="polite">
        Turn {turnOf(point)}
      </p>
      <ul className="graph__legend">
        {lines.map((line) => (
          <li key={line.playerId}>
            <Key line={line} />
            <span>{line.name}</span>
            <strong>{percent(line.chances[point] ?? 0)}</strong>
          </li>
        ))}
      </ul>
      <svg
        className="graph__plot"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Estimated win chance of each player by turn. Use the left and right arrow keys to read a turn."
        tabIndex={0}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onKeyDown={onKey}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((chance) => (
          <g key={chance}>
            <line className="graph__grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(chance)} y2={y(chance)} />
            <text className="graph__tick" x={LEFT - 6} y={y(chance) + 4} textAnchor="end">
              {percent(chance)}
            </text>
          </g>
        ))}
        {ticks.map((turn) => (
          <text key={turn} className="graph__tick" x={x(turn)} y={HEIGHT - 18} textAnchor="middle">
            {turn}
          </text>
        ))}
        <text className="graph__tick" x={(LEFT + WIDTH - RIGHT) / 2} y={HEIGHT - 3} textAnchor="middle">
          Turn
        </text>
        <line className="graph__cursor" x1={x(turnOf(point))} x2={x(turnOf(point))} y1={TOP} y2={HEIGHT - BOTTOM} />
        {lines.map((line) => (
          <polyline
            key={line.playerId}
            className="graph__line"
            stroke={line.color}
            strokeDasharray={line.dash}
            points={line.chances.map((chance, i) => `${x(turnOf(i))},${y(chance)}`).join(" ")}
          />
        ))}
        {ends.map((end) => (
          <g key={end.line.playerId}>
            <circle className="graph__dot" cx={end.at} cy={end.y} r="4" fill={end.line.color} />
            {named(end) && (
              <text className="graph__name" x={end.x} y={end.y - 8 - rowOf(end) * 14} textAnchor="end">
                {end.line.name}
              </text>
            )}
          </g>
        ))}
        {lines.map((line) => {
          const end = line.chances.length - 1;
          const shown = Math.min(point, end);
          return (
            <circle
              key={line.playerId}
              className="graph__dot"
              cx={x(turnOf(shown))}
              cy={y(line.chances[shown] ?? 0)}
              r="4.5"
              fill={line.color}
            />
          );
        })}
      </svg>
      <details className="graph__table">
        <summary>Show as a table</summary>
        <div className="graph__scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Turn</th>
                {lines.map((line) => (
                  <th key={line.playerId} scope="col">
                    {line.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.history.map((entry, i) => (
                <tr key={i}>
                  <th scope="row">{entry.turn}</th>
                  {lines.map((line, p) => (
                    <td key={line.playerId}>{percent(entry.chances[p] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
