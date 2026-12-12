/**
 * The two dice as cubes, seen from above: the big face on top is the value,
 * with a side in view below and beside it. In a roll each die turns its own way
 * for its own time (diceTumble.ts) and slows down onto the value. The styles
 * are in styles.css.
 */
import type { CSSProperties } from "react";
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
  return (
    <div
      className={`die ${tumble ? "die--rolling" : ""}`}
      style={tumble && movement(tumble)}
      role="img"
      aria-label={`Die showing ${value}`}
    >
      <div className="die__tilt">
        <div className="die__spin">
          <div className={`die__cube die__cube--show-${value}`}>
            {FACES.map((face) => (
              <div key={face} className={`die__face die__face--${face}`}>
                {Array.from({ length: 9 }, (_, cell) => (
                  <span key={cell} className={PIPS[face]!.includes(cell) ? "pip" : undefined} />
                ))}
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
