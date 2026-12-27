/** What the admin page's pages are made of: cards, figures, bars and tables. */
import type { ReactNode } from "react";
import type { Share } from "../../../server/src/adminApi.js";
import { Icon, type IconName } from "./Icon.js";
import { changeOf, percent, signed, words } from "./numbers.js";

/** How wide a card is on a computer, of twelve. */
export type Size = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 12;

export const Card = ({ size = 12, title, says, children }: { size?: Size; title: string; says?: string; children: ReactNode }) => (
  <section className={`admin__card admin__wide${size}`}>
    <h2>{title}</h2>
    {says && <p>{says}</p>}
    {children}
  </section>
);

/** One number with what it is, and a note under it. */
export const Figure = ({ icon, name, value, children }: { icon: IconName; name: string; value: ReactNode; children: ReactNode }) => (
  <section className="admin__card admin__number">
    <h2>{name}</h2>
    <span className="admin__disc">
      <Icon name={icon} />
    </span>
    <strong>{value}</strong>
    <p>{children}</p>
  </section>
);

/** What a number is compared with: "the 30 days before"; null: that wasn't counted, or not all of it. */
export type Against = string | null;

/** How a number changed. `points`: both are percentages. `plain`: more is neither good nor bad. */
export function Change({ now, before, against, points = false, plain = false }: { now: number | null; before: number | null; against: Against; points?: boolean; plain?: boolean }) {
  if (against === null) return "Nothing earlier to compare with";
  if (now === null || before === null) return `None in ${now === null ? "this time" : against}`;
  const change = points ? { words: signed(now - before, Math.abs(now - before) === 1 ? " point" : " points"), up: now >= before } : changeOf(now, before);
  if (!change) return `None in ${against}`;
  if (/^\+0\D/.test(change.words)) return `The same as ${against}`;
  return (
    <>
      <span className={plain ? "admin__change" : change.up ? "admin__change admin__change--up" : "admin__change admin__change--down"}>{change.words}</span> against {against}
    </>
  );
}

export interface Bar {
  name: string;
  value: number;
  /** Said instead of the number. */
  says?: string;
  under?: string;
  /** What it is known by in the game: a dot in it. */
  color?: string;
  /** Too much: the bar is red. */
  bad?: boolean;
}

/** Amounts as bars, the longest full; or of `most`. */
export function Bars({ bars, most = Math.max(...bars.map(({ value }) => value), 1) }: { bars: Bar[]; most?: number }) {
  return (
    <ul className="admin__bars">
      {bars.map(({ name, value, says, under, color, bad }) => (
        <li key={name} className={bad ? "admin__bad" : undefined}>
          <span>
            {color && <em style={{ background: color }} />}
            {name}
          </span>
          <b>{says ?? words(value)}</b>
          <i style={{ width: `${most > 0 ? Math.min(100, (value / most) * 100) : 0}%` }} />
          {under && <small>{under}</small>}
        </li>
      ))}
    </ul>
  );
}

/** The same with each one's part of the whole: "12 (40%)". */
export const parts = (bars: Bar[], whole: number): Bar[] => bars.map((bar) => ({ ...bar, says: `${words(bar.value)} (${percent(bar.value, whole)}%)` }));

/** Numbers in a row, each with what it is under it. */
export const Facts = ({ facts }: { facts: Array<{ what: string; value: string }> }) => (
  <ul className="admin__facts">
    {facts.map(({ what, value }) => (
      <li key={what}>
        <strong>{value}</strong>
        {what}
      </li>
    ))}
  </ul>
);

/** Wins beside a fair share of them: the line in the middle is 100%, the end twice that. */
export const FairBars = ({ sides }: { sides: Array<{ name: string; share: Share }> }) => (
  <>
    <ul className="admin__bars admin__fair">
      {sides.map(({ name, share: { won, fair } }) => (
        <li key={name}>
          <span>{name}</span>
          <b>{`${percent(won, fair)}%`}</b>
          <i style={{ width: `${fair > 0 ? Math.min(100, (won / fair) * 50) : 0}%` }} />
          <small>{`Won ${words(won)}, a fair share is ${words(fair)}`}</small>
        </li>
      ))}
    </ul>
    <p>The line in the middle is a fair share, 100%.</p>
  </>
);

/** The steps from a visit to a game, and with `losses` how many stop at each. */
export function Steps({ names, reached, losses = false }: { names: readonly string[]; reached: number[]; losses?: boolean }) {
  const first = reached[0] ?? 0;
  const bars = names.map((name, i): Bar => {
    const [here, next] = [reached[i] ?? 0, reached[i + 1]];
    return {
      name,
      value: here,
      says: i === 0 ? words(here) : `${words(here)} (${percent(here, first)}%)`,
      ...(losses && next !== undefined && here > 0 ? { under: `${words(here - next)} went no further (${percent(here - next, here)}%)` } : {}),
    };
  });
  return <Bars bars={bars} most={first} />;
}

/** The first column is what the row is about, and heads it; the others are numbers. */
export const Table = ({ heads, rows }: { heads: string[]; rows: Array<{ key: string; cells: ReactNode[] }> }) => (
  <div className="admin__scroll">
    <table>
      <thead>
        <tr>
          {heads.map((head) => (
            <th key={head} scope="col">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, cells }) => (
          <tr key={key}>
            {cells.map((cell, i) => (i === 0 ? <th key={i} scope="row">{cell}</th> : <td key={i}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
