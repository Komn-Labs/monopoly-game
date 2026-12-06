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

function Die({ value, rolling }: { value: number; rolling: boolean }) {
  const pips = PIPS[value] ?? [];
  return (
    <div className={`die ${rolling ? "die--rolling" : ""}`} role="img" aria-label={`Die showing ${value}`}>
      {Array.from({ length: 9 }, (_, cell) => (
        <span key={cell} className={pips.includes(cell) ? "pip" : undefined} />
      ))}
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
