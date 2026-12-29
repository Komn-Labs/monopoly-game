/**
 * The admin page's charts: plain SVG, no library (docs/ADMIN.md, section 7).
 * Colours are checked for colour-blind readers in both looks, and every chart
 * has its numbers in a table, as a picture alone doesn't reach everyone.
 */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Counts } from "../../../server/src/adminApi.js";
import { countryName } from "./countries.js";
import { Icon } from "./Icon.js";
import { many, percent, total, words, type Span } from "./numbers.js";
import { Table } from "./parts.js";
import { WORLD } from "./worldMap.js";

/** In this order; each keeps its meaning on a page. */
export const COLORS = ["var(--admin-one)", "var(--admin-two)", "var(--admin-three)", "var(--admin-rest)"] as const;

/** The width of the element, in pixels: text in a chart must not shrink with it. */
function useWidth() {
  const element = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry!.contentRect.width))));
    watcher.observe(element.current!);
    return () => watcher.disconnect();
  }, []);
  return [element, width] as const;
}

type Point = readonly [x: number, y: number];

/** A smooth line through the points that never goes above or below them. */
export function smooth(points: Point[]): string {
  const round = (n: number) => Math.round(n * 10) / 10;
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0]));
  const tilts = points.map((_, i) => {
    const [left, right] = [slopes[i - 1], slopes[i]];
    if (left === undefined || right === undefined) return left ?? right ?? 0;
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
  });
  return points
    .map(([x, y], i) => {
      if (i === 0) return `M${round(x)} ${round(y)}`;
      const [fromX, fromY] = points[i - 1]!;
      const third = (x - fromX) / 3;
      return `C${[fromX + third, fromY + tilts[i - 1]! * third, x - third, y - tilts[i]! * third, x, y].map(round).join(" ")}`;
    })
    .join("");
}

/** The points in runs: a day that wasn't counted leaves a gap. */
export function runsOf(values: Array<number | null>, at: (index: number, value: number) => Point): Point[][] {
  const runs: Point[][] = [[]];
  values.forEach((value, i) => (value === null ? runs.push([]) : runs.at(-1)!.push(at(i, value))));
  return runs.filter((run) => run.length > 0);
}

/** The lines across: at most five, at round numbers. */
export function linesOf(highest: number): number[] {
  let step = 1;
  for (let ten = 1; highest / step > 4; ten *= 10) step = [1, 2, 5, 10].map((n) => n * ten).find((n) => highest / n <= 4) ?? step;
  return Array.from({ length: Math.max(1, Math.ceil(highest / step)) + 1 }, (_, i) => i * step);
}

export interface TimeChartProps {
  spans: Span[];
  /** What each value of a span is. One: a line. More: bars, one on the other. */
  series: string[];
  /** What `before` is: "The 30 days before"; null: it isn't shown. */
  before?: string | null;
  tall?: boolean;
  /** Heads the first column of its table. */
  when?: string;
  /** What it shows, for a reader who can't see it. */
  about?: string;
  /** Writes a value: "$1,200". */
  unit?: (value: number) => string;
}

export function TimeChart({ spans, series, before = null, tall = false, when = "Days", about = `${series.join(" and ")} over time`, unit = words }: TimeChartProps) {
  const [box, width] = useWidth();
  const shade = useId();
  const [left, bottom, height] = [unit === words ? 44 : 54, 26, tall ? 300 : 212];
  const bars = series.length > 1;
  const stacks = spans.map(({ values }) => values.reduce<number>((sum, value) => sum + (value ?? 0), 0));
  const lines = linesOf(Math.max(1, ...stacks, ...(before ? spans.map((span) => span.before ?? 0) : [])));
  const top = lines.at(-1)!;
  const wide = (width - left) / spans.length;
  const y = (value: number) => 8 + (height - bottom - 8) * (1 - value / top);
  const at = (i: number, value: number): Point => [left + wide * (i + 0.5), y(value)];
  const every = Math.max(1, Math.ceil(spans.length / (width / 86)));
  // What still runs is drawn with dots, or it would look like a fall.
  const running = spans.findIndex((span) => span.running);
  const line = bars ? [] : runsOf(spans.map(({ values }) => values[0]!), at);
  const say = (value: number | null) => (value === null ? "not counted" : unit(value));
  return (
    <>
      <div ref={box} className="admin__chart">
        <svg width={width} height={height} role="img" aria-label={`${about}. The numbers are in the table.`}>
          {lines.map((value) => (
            <g key={value}>
              <line x1={left} x2={width} y1={y(value)} y2={y(value)} />
              <text x={left - 8} y={y(value) + 4} textAnchor="end">
                {unit(value)}
              </text>
            </g>
          ))}
          {before && runsOf(spans.map((span) => span.before), at).map((run, i) => <path key={i} className="admin__old" d={smooth(run)} />)}
          {!bars && (
            <linearGradient id={shade} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={COLORS[0]} stopOpacity="0.26" />
              <stop offset="1" stopColor={COLORS[0]} stopOpacity="0" />
            </linearGradient>
          )}
          {line.map((run, i) => {
            const end = run.at(-1)!;
            const open = run.length > 1 && running >= 0 && end[0] === at(running, 0)[0];
            const over = open ? run.slice(0, -1) : run;
            const drawn = smooth(over);
            const last = open ? `L${end[0]} ${end[1]}` : "";
            return (
              <g key={i} fill="none" stroke={COLORS[0]} strokeWidth="2.5" strokeLinecap="round">
                {run.length > 1 && <path d={`${drawn}${last}L${end[0]} ${y(0)}L${run[0]![0]} ${y(0)}Z`} fill={`url(#${shade})`} stroke="none" />}
                <path d={drawn} />
                {open && <path d={`M${over.at(-1)!.join(" ")}${last}`} strokeDasharray="1 6" />}
                {(spans.length < 32 || run.length === 1) && run.map(([x, up]) => <circle key={x} cx={x} cy={up} r="3.5" fill="var(--admin-card)" strokeWidth="2" />)}
              </g>
            );
          })}
          {bars && spans.map(({ name, values }, i) => <Stack key={name} values={values} middle={at(i, 0)[0]} width={Math.min(14, wide * 0.62)} y={y} />)}
          {spans.map(({ name, short, values, before: old }, i) => {
            const middle = at(i, 0)[0];
            const last = middle > width - 26;
            return (
              <g key={name}>
                {(spans.length - 1 - i) % every === 0 && (
                  <text x={last ? width : middle} y={height - 5} textAnchor={last ? "end" : "middle"}>
                    {short}
                  </text>
                )}
                <rect
                  className="admin__hit"
                  x={left + wide * i}
                  y="0"
                  width={wide}
                  height={height - bottom}
                  data-tip={[name, ...series.map((one, k) => `${one}: ${say(values[k]!)}`), ...(before ? [`${before}: ${say(old)}`] : [])].join("\n")}
                />
              </g>
            );
          })}
        </svg>
      </div>
      {(bars || before) && (
        <div className="admin__key">
          {series.map((one, i) => (
            <span key={one}>
              <i style={{ background: COLORS[i] }} />
              {one}
            </span>
          ))}
          {before && (
            <span>
              <i className="admin__line" />
              {before}
            </span>
          )}
        </div>
      )}
      <Numbers>
        <Table
          heads={[when, ...series, ...(before ? [before] : [])]}
          rows={spans.map(({ name, values, before: old }) => ({ key: name, cells: [name, ...values.map(say), ...(before ? [say(old)] : [])] })).reverse()}
        />
      </Numbers>
    </>
  );
}

/** Amounts on top of each other, with a small gap between; the uppermost has round corners. */
function Stack({ values, middle, width, y }: { values: Array<number | null>; middle: number; width: number; y: (value: number) => number }) {
  const uppermost = values.reduce<number>((last, value, i) => (value ? i : last), -1);
  let base = 0;
  return values.map((value, i) => {
    if (!value) return null;
    const [low, high] = [y(base) - (base > 0 ? 2 : 0), y(base + value)];
    base += value;
    const tall = Math.max(1, low - high);
    const round = i === uppermost ? Math.min(4, width / 2, tall) : 0;
    const x = middle - width / 2;
    return <path key={i} fill={COLORS[i]} d={`M${x} ${low}V${low - tall + round}q0 ${-round} ${round} ${-round}h${width - 2 * round}q${round} 0 ${round} ${round}V${low}Z`} />;
  });
}

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const hourName = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;

/** Games by day of the week, Monday first, and hour: from `0/21` (0: Sunday). */
export const weekOf = (hours: Counts): Array<{ day: string; games: number[] }> =>
  WEEK.map((day, i) => ({ day, games: Array.from({ length: 24 }, (_, hour) => hours[`${(i + 1) % 7}/${String(hour).padStart(2, "0")}`] ?? 0) }));

/** The week by the hour, each hour the stronger the more games start in it. */
export function Heat({ hours }: { hours: Counts }) {
  const week = weekOf(hours);
  const most = Math.max(1, ...week.flatMap(({ games }) => games));
  return (
    <>
      <div className="admin__heat" role="img" aria-label="Games started by day of the week and hour. The numbers are in the table.">
        {week.map(({ day, games }) => (
          <Fragment key={day}>
            <b>{day.slice(0, 3)}</b>
            {games.map((count, hour) => (
              <i key={hour} style={{ background: `var(--admin-map${shadeOf(count, most)})` }} data-tip={`${day} ${hourName(hour)}\n${many(count, "game")} started`} />
            ))}
          </Fragment>
        ))}
        <b />
        {Array.from({ length: 24 }, (_, hour) => (
          <small key={hour}>{hour % 6 === 0 ? hour : ""}</small>
        ))}
      </div>
      <MapKey />
      <Numbers>
        <Table heads={["Hour", ...WEEK.map((day) => day.slice(0, 3))]} rows={Array.from({ length: 24 }, (_, hour) => ({ key: String(hour), cells: [hourName(hour), ...week.map(({ games }) => words(games[hour]!))] }))} />
      </Numbers>
    </>
  );
}

/** The numbers of a chart, behind a button in its card's corner. */
export const Numbers = ({ children }: { children: ReactNode }) => (
  <details className="admin__table">
    <summary aria-label="Show the numbers" title="Show the numbers">
      <Icon name="dots" />
    </summary>
    {children}
  </details>
);

/** Parts of a whole, with the first one's share in the middle. */
export function Ring({ parts, says }: { parts: Array<{ name: string; value: number }>; says: string }) {
  const whole = parts.reduce((sum, { value }) => sum + value, 0);
  const round = 2 * Math.PI * 62;
  let from = 0;
  return (
    <>
      <svg className="admin__ring" viewBox="0 0 160 160" role="img" aria-label={parts.map(({ name, value }) => `${name} ${percent(value, whole)}%`).join(", ")}>
        <circle cx="80" cy="80" r="62" fill="none" stroke="var(--admin-map0)" strokeWidth="16" />
        {parts.map(({ name, value }, i) => {
          if (value === 0) return null;
          const long = (value / whole) * round;
          const start = from;
          from += long;
          return (
            <circle
              key={name} cx="80" cy="80" r="62" fill="none" stroke={COLORS[i]} strokeWidth="16"
              strokeDasharray={`${long === round ? round : Math.max(long - 3, 1)} ${round}`} strokeDashoffset={-start} transform="rotate(-90 80 80)"
              data-tip={`${name}\n${words(value)} (${percent(value, whole)}%)`}
            />
          );
        })}
        <text x="80" y="84">{`${percent(parts[0]!.value, whole)}%`}</text>
        <text x="80" y="103" className="admin__small">
          {says}
        </text>
      </svg>
      <ul className="admin__rows">
        {parts.map(({ name, value }, i) => (
          <li key={name}>
            <i style={{ background: COLORS[i] }} />
            {name}
            <b>{`${percent(value, whole)}%`}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

const SHADES = ["None", "Few", "Some", "Many", "Most"] as const;
/** What the five strengths of a colour mean. */
export const MapKey = ({ names = SHADES }: { names?: readonly string[] }) => (
  <div className="admin__key">
    {names.map((name, i) => (
      <span key={name}>
        <i style={{ background: `var(--admin-map${i})` }} />
        {name}
      </span>
    ))}
  </div>
);
/** How strong a country's colour is, 0 to 4, beside the one with the most. */
export const shadeOf = (count: number, most: number): number => (count === 0 ? 0 : count / most > 0.6 ? 4 : count / most > 0.3 ? 3 : count / most > 0.12 ? 2 : 1);

/** The world, each country the stronger the more visits it has. What isn't on the map is said under it. */
export function WorldMap({ visits, explained = false }: { visits: Counts; explained?: boolean }) {
  const most = Math.max(1, ...WORLD.map(([code]) => visits[code] ?? 0));
  const drawn = new Set(WORLD.map(([code]) => code));
  const missing = Object.keys(visits).filter((code) => !drawn.has(code));
  return (
    <div className="admin__world">
      <svg viewBox="60 4 900 422" role="img" aria-label={`World map of ${many(total(visits), "daily visit")}. The numbers are in the table of countries.`}>
        {WORLD.map(([code, outline], i) => {
          const count = visits[code] ?? 0;
          return <path key={i} d={outline} style={{ fill: `var(--admin-map${shadeOf(count, most)})` }} {...(count > 0 && { "data-tip": `${countryName(code)}\n${many(count, "daily visit")}` })} />;
        })}
      </svg>
      {explained && <MapKey />}
      {missing.length > 0 && <p>{`Not on the map: ${missing.map((code) => `${countryName(code)} (${words(visits[code]!)})`).join(", ")}.`}</p>}
    </div>
  );
}

/** What is under the pointer or the finger, in a small box beside it: for anything with `data-tip`. */
export function Tips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const show = ({ target, clientX: x, clientY: y }: PointerEvent) => {
      const text = target instanceof Element ? target.closest("[data-tip]")?.getAttribute("data-tip") : null;
      setTip((old) => (text ? { text, x, y } : old && null));
    };
    const hide = () => setTip(null);
    addEventListener("pointermove", show);
    addEventListener("pointerdown", show);
    addEventListener("scroll", hide, true);
    return () => {
      removeEventListener("pointermove", show);
      removeEventListener("pointerdown", show);
      removeEventListener("scroll", hide, true);
    };
  }, []);
  if (!tip) return null;
  const right = tip.x > innerWidth / 2;
  return (
    <div className="admin__tip" aria-hidden style={{ top: Math.max(8, Math.min(tip.y + 16, innerHeight - 130)), ...(right ? { right: innerWidth - tip.x + 12 } : { left: tip.x + 14 }) }}>
      {tip.text}
    </div>
  );
}
