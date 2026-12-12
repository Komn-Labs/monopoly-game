/**
 * The two dice as cubes. A die is turned so the face with its value is in
 * front; a slight tilt keeps the top and a side in view. While rolling it
 * tumbles, and then it lands on the value. The styles are in styles.css.
 */
import { useState } from "react";
import type { DiceRoll } from "@game/shared";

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

function Die({ value, rolling }: { value: number; rolling: boolean }) {
  // Only a die that has rolled here lands: one shown after a refresh just sits.
  const [rolled, setRolled] = useState(false);
  if (rolling && !rolled) setRolled(true);
  const state = rolling ? "die--rolling" : rolled ? "die--landed" : "";

  return (
    <div className={`die ${state}`} role="img" aria-label={`Die showing ${value}`}>
      <div className="die__tilt">
        <div className="die__spin">
          {/* The tumbling turns the whole cube, so it isn't also turned to each passing value. */}
          <div className={`die__cube die__cube--show-${rolling ? 1 : value}`}>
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

export function Dice({ dice, rolling }: { dice: DiceRoll; rolling: boolean }) {
  return (
    <div className="dice">
      <Die value={dice[0]} rolling={rolling} />
      <Die value={dice[1]} rolling={rolling} />
    </div>
  );
}
