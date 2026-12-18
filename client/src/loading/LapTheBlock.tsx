/**
 * "Lap the block" (lapGame.ts): a game to play while a page loads. The rolling
 * dice of the real game (Dice.tsx), a token that hops round 12 tiles, and the
 * money banked each time it comes past Start. The best is kept in this browser.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PLAYER_COLORS, type DiceRoll, type ThemeId } from "@game/shared";
import { PlayerToken } from "../board/PlayerToken.js";
import { GROUP_COLORS } from "../board/theme.js";
import flagUrl from "../assets/icons/chequered-flag.svg";
import umbrellaUrl from "../assets/icons/beach-with-umbrella.svg";
import { Dice } from "../game/Dice.js";
import { THROWS, randomTumble, tumbleMs, type Tumble } from "../game/diceTumble.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { GO_TO_JAIL, HOLIDAY, JAIL, LAP_TILES, START, describeLapTurn, lapRoll, newLap, type LapNote } from "./lapGame.js";

const BEST_KEY = "boardGame.lapBest";
/** How long the token takes to hop onto a tile. */
const HOP_MS = 150;

/** Where each tile sits on a 4 × 4 grid: Start bottom right, then clockwise round the edge. */
const CELLS: Array<[row: number, column: number]> = [
  [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3], [1, 4], [2, 4], [3, 4],
];
/** The pairs of lots along each side, in the board's colours. */
const LOT_COLORS: Record<number, string> = {
  1: GROUP_COLORS.lightBlue,
  2: GROUP_COLORS.lightBlue,
  4: GROUP_COLORS.orange,
  5: GROUP_COLORS.orange,
  7: GROUP_COLORS.red,
  8: GROUP_COLORS.red,
  10: GROUP_COLORS.green,
  11: GROUP_COLORS.green,
};

const money = (amount: number) => `$${amount.toLocaleString("en-US")}`;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const rollDie = () => 1 + Math.floor(Math.random() * 6);

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(cash: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(cash));
  } catch {
    // No storage: the best lasts as long as the page.
  }
}

function Corner({ tile }: { tile: number }) {
  if (tile === START)
    return (
      <>
        <img className="lap__icon" src={flagUrl} alt="" draggable={false} />
        <span className="lap__name">Start</span>
      </>
    );
  if (tile === HOLIDAY)
    return (
      <>
        <img className="lap__icon" src={umbrellaUrl} alt="" draggable={false} />
        <span className="lap__name">Holiday</span>
      </>
    );
  if (tile === JAIL)
    return (
      <>
        <span className="lap__bars" aria-hidden />
        <span className="lap__name">Jail</span>
      </>
    );
  return (
    <>
      <span className="lap__arrow" aria-hidden>
        ➜
      </span>
      <span className="lap__name">Go to Jail</span>
    </>
  );
}

/** A coin of money flying up from the token: "+$200". */
interface Burst {
  id: number;
  text: string;
}

const bonusOf = (notes: LapNote[]) => notes.find((n) => n.kind === "passedStart" || n.kind === "landedOnStart") as { amount: number } | undefined;

export function LapTheBlock({ look }: { look: ThemeId }) {
  const [lap, setLap] = useState(newLap);
  const [shownAt, setShownAt] = useState(START);
  const [dice, setDice] = useState<DiceRoll>([1, 1]);
  const [tumble, setTumble] = useState<Tumble | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Roll the dice to go round the block.");
  const [burst, setBurst] = useState<Burst | null>(null);
  const [best, setBest] = useState(readBest);
  const [newBest, setNewBest] = useState(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      run();
    }, ms);
    timers.current.add(timer);
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const roll = () => {
    if (busy) return;
    const rolled: DiceRoll = [rollDie(), rollDie()];
    const turn = lapRoll(lap, rolled);
    const still = reducedMotion();
    setBusy(true);

    const settle = () => {
      if (turn.sentTo !== null) setShownAt(turn.sentTo);
      setLap(turn.state);
      setMessage(describeLapTurn(rolled, turn));
      const bonus = bonusOf(turn.notes);
      if (bonus) setBurst({ id: turn.state.rolls, text: `+${money(bonus.amount)}` });
      if (turn.state.banked > Math.max(best, newLap().banked)) {
        setBest(turn.state.banked);
        setNewBest(true);
        saveBest(turn.state.banked);
      }
      setBusy(false);
    };
    const hop = (i: number) => {
      if (i >= turn.path.length) return settle();
      setShownAt(turn.path[i]!);
      later(still ? 0 : HOP_MS, () => hop(i + 1));
    };

    if (still) {
      setDice(rolled);
      hop(0);
      return;
    }
    const thrown = randomTumble(dice, rolled, THROWS[look]);
    setDice(rolled);
    setTumble(thrown);
    later(tumbleMs(thrown), () => {
      setTumble(null);
      hop(0);
    });
  };

  return (
    <LookOf theme={look}>
      <div className="lap">
        <div className="lap__board" role="img" aria-label={`A small board of ${LAP_TILES} tiles; your token is on ${tileName(shownAt)}`}>
          {CELLS.map(([row, column], tile) => (
            <div
              key={tile}
              className={`lap__tile ${tile % 3 === 0 ? "lap__tile--corner" : ""} ${tile === GO_TO_JAIL ? "lap__tile--police" : ""}`}
              style={{ gridRow: row, gridColumn: column, "--lot": LOT_COLORS[tile] } as CSSProperties}
            >
              {tile % 3 === 0 ? <Corner tile={tile} /> : <span className="lap__lot" aria-hidden />}
              {tile === shownAt && (
                <span key={`${lap.rolls}-${shownAt}`} className="lap__token">
                  <PlayerToken color={PLAYER_COLORS[0]!.value} className="lap__piece" up={!busy} />
                </span>
              )}
              {tile === START && burst && (
                <span key={burst.id} className="lap__burst" aria-hidden>
                  {burst.text}
                </span>
              )}
            </div>
          ))}
          <div className="lap__middle">
            <Dice dice={dice} tumble={tumble} />
          </div>
        </div>

        <div className="lap__side">
          <dl className="lap__score">
            <div>
              <dt>Cash</dt>
              <dd>{money(lap.banked)}</dd>
            </div>
            <div>
              <dt>Laps</dt>
              <dd>{lap.laps}</dd>
            </div>
            <div>
              <dt>Best</dt>
              <dd>
                {best > 0 ? money(best) : "–"}
                {newBest && <span className="lap__new">New!</span>}
              </dd>
            </div>
          </dl>
          <p className="lap__message" role="status">
            {busy ? "Rolling…" : message}
          </p>
          <button type="button" className="roll-button lap__roll" onClick={roll} disabled={busy}>
            {lap.inJail ? "Roll to leave Jail" : "Roll the dice"}
          </button>
          <p className="lap__note">Just for fun: it doesn't touch any game.</p>
        </div>
      </div>
    </LookOf>
  );
}

function tileName(tile: number): string {
  if (tile === START) return "Start";
  if (tile === JAIL) return "Jail";
  if (tile === HOLIDAY) return "Holiday";
  if (tile === GO_TO_JAIL) return "Go to Jail";
  return `lot ${tile}`;
}
