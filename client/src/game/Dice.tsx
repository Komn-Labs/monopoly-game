/**
 * The two dice. Lying still they are flat: only the top, with its value. While
 * they roll each is a cube that turns its own way for its own time
 * (diceTumble.ts), and it lies flat again as soon as it stops. The styles are
 * in styles.css.
 */
import { useState, type CSSProperties } from "react";
import type { DiceRoll } from "@game/shared";
import type { DieTumble, Tumble } from "./diceTumble.js";

/** Which cells of a 3×3 grid have a pip, for each face. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const FACES = [1, 2, 3, 4, 5, 6];

const pips = (value: number) =>
  Array.from({ length: 9 }, (_, cell) => <span key={cell} className={PIPS[value]?.includes(cell) ? "pip" : undefined} />);

/** This roll's movement, as the variables the animations in styles.css read. */
function movement({ ms, spin: [x, y, z], drift, lift }: DieTumble) {
  return {
    "--roll-time": `${ms}ms`,
    "--spin-x": `${x}deg`,
    "--spin-y": `${y}deg`,
    "--spin-z": `${z}deg`,
    "--drift": `${drift.toFixed(2)}em`,
    "--lift": `${(-lift).toFixed(2)}em`,
  } as CSSProperties;
}

function Die({ value, tumble }: { value: number; tumble?: DieTumble }) {
  // The roll this die has finished: it lies still while the other may still be turning.
  const [stopped, setStopped] = useState<DieTumble>();
  const label = `Die showing ${value}`;

  if (!tumble || stopped === tumble) {
    return (
      <div className="die" role="img" aria-label={label}>
        {pips(value)}
      </div>
    );
  }

  return (
    <div className="die die--rolling" style={movement(tumble)} role="img" aria-label={label}>
      <div className="die__throw">
        <div className="die__spin" onAnimationEnd={() => setStopped(tumble)}>
          {/* Turned to the value from the start, so the spin slows down onto it. */}
          <div className={`die__cube die__cube--show-${value}`}>
            {FACES.map((face) => (
              <div key={face} className={`die__face die__face--${face}`}>
                {pips(face)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** `tumble` is how they are moving, or null while they lie still. */
export function Dice({ dice, tumble }: { dice: DiceRoll; tumble: Tumble | null }) {
  return (
    <div className="dice">
      <Die value={dice[0]} tumble={tumble?.[0]} />
      <Die value={dice[1]} tumble={tumble?.[1]} />
    </div>
  );
}
