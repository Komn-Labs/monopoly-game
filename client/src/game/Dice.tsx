/**
 * The two dice as cubes, seen from above: the big face on top is the value,
 * with a side in view below and beside it. A roll is one turn that slows down
 * and stops on the value, the second die just behind the first. The styles are
 * in styles.css.
 */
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
  return (
    <div className={`die ${rolling ? "die--rolling" : ""}`} role="img" aria-label={`Die showing ${value}`}>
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

export function Dice({ dice, rolling }: { dice: DiceRoll; rolling: boolean }) {
  return (
    <div className="dice">
      <Die value={dice[0]} rolling={rolling} />
      <Die value={dice[1]} rolling={rolling} />
    </div>
  );
}
