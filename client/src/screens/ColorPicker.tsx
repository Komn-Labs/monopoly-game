/** A row of colour swatches: the new game screen picks each player's colour with it, and so does the waiting room. */
import { PLAYER_COLORS } from "@game/shared";
import { PlayerToken, tokenNameFor } from "../board/PlayerToken.js";

interface ColorPickerProps {
  /** What the group is called for a screen reader, e.g. "Player 1 colour". */
  label: string;
  /** The chosen colour (a PLAYER_COLORS value). */
  value: string;
  /** The colours someone else has: shown but not allowed. */
  taken: readonly string[];
  onPick: (color: string) => void;
  /** Who has each taken colour, shown under its coin (the waiting room). */
  owners?: Readonly<Record<string, string>>;
}

const capitalized = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** The name of the piece that comes with a colour, e.g. "Dog". */
export const pieceName = (color: string) => capitalized(tokenNameFor(color));

export function ColorPicker({ label, value, taken, onPick, owners }: ColorPickerProps) {
  // Each colour shows, and is named for, the piece that comes with it.
  return (
    <div className="setup__colors" role="radiogroup" aria-label={label}>
      {PLAYER_COLORS.map((color) => {
        const selected = value === color.value;
        const isTaken = !selected && taken.includes(color.value);
        const name = pieceName(color.value);
        return (
          <button
            key={color.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={isTaken ? `${name} (taken)` : name}
            title={isTaken ? `${name} (taken)` : name}
            disabled={isTaken}
            className={`swatch swatch--coin ${selected ? "swatch--selected" : ""}`}
            onClick={() => onPick(color.value)}
          >
            <PlayerToken color={color.value} className="swatch__coin" up={selected} />
            {isTaken && owners?.[color.value] && (
              <small className="swatch__owner" aria-hidden>
                {owners[color.value]}
              </small>
            )}
          </button>
        );
      })}
    </div>
  );
}
