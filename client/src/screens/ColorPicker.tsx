/** A row of colour swatches: the new game screen picks each player's colour with it, and so does the waiting room. */
import { PLAYER_COLORS } from "@game/shared";
import { PlayerToken, tokenNameFor } from "../board/PlayerToken.js";
import { useLook } from "../themes/ThemeRoot.js";

interface ColorPickerProps {
  /** What the group is called for a screen reader, e.g. "Player 1 colour". */
  label: string;
  /** The chosen colour (a PLAYER_COLORS value). */
  value: string;
  /** The colours someone else has: shown but not allowed. */
  taken: readonly string[];
  onPick: (color: string) => void;
}

const capitalized = (word: string) => word[0]!.toUpperCase() + word.slice(1);

export function ColorPicker({ label, value, taken, onPick }: ColorPickerProps) {
  // A theme with coins shows, and names, the piece that comes with each colour.
  const look = useLook();
  return (
    <div className="setup__colors" role="radiogroup" aria-label={label}>
      {PLAYER_COLORS.map((color) => {
        const selected = value === color.value;
        const isTaken = !selected && taken.includes(color.value);
        const name = look ? capitalized(tokenNameFor(color.value)) : color.name;
        return (
          <button
            key={color.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={isTaken ? `${name} (taken)` : name}
            title={isTaken ? `${name} (taken)` : name}
            disabled={isTaken}
            className={`swatch ${selected ? "swatch--selected" : ""} ${look ? "swatch--coin" : ""}`}
            style={look ? undefined : { background: color.value }}
            onClick={() => onPick(color.value)}
          >
            {look && <PlayerToken color={color.value} className="swatch__coin" up={selected} />}
          </button>
        );
      })}
    </div>
  );
}
