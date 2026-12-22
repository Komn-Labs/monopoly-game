/**
 * Which theme a game on one screen is played in: how the board, pieces, houses
 * and cards look. The setup page behind it changes at once. Online the host
 * picks in the waiting room instead (RoomTheme.tsx). Not shown while there is
 * only one theme to play in.
 */
import { PLAYER_COLORS, THEMES, type ThemeId } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { LOOKS, LookOf } from "../themes/ThemeRoot.js";

/** The pieces shown on each choice: the first three colours. */
const SAMPLE = PLAYER_COLORS.slice(0, 3);

interface ThemePickerProps {
  value: ThemeId;
  onPick: (theme: ThemeId) => void;
}

export function ThemePicker({ value, onPick }: ThemePickerProps) {
  if (THEMES.length < 2) return null;
  return (
    <fieldset className="themes">
      <legend>Theme</legend>
      <div className="themes__choices">
        {THEMES.map(({ id, name }) => (
          <label key={id} className={`themes__choice ${id === value ? "themes__choice--picked" : ""}`}>
            <input type="radio" name="theme" value={id} checked={id === value} onChange={() => onPick(id)} />
            {/* Drawn in that theme, whichever one the page is in. */}
            <LookOf theme={id}>
              <span className={`themes__sample themes__sample--${id}`} aria-hidden>
                <span className="themes__strip" style={{ background: LOOKS[id].sets.lightBlue }}>
                  <HouseIcon className="themes__house" />
                  <HouseIcon className="themes__house" />
                  <HotelIcon className="themes__hotel" />
                </span>
                <span className="themes__pieces">
                  {SAMPLE.map((color) => (
                    <PlayerToken key={color.value} color={color.value} className="themes__piece" />
                  ))}
                </span>
              </span>
            </LookOf>
            <span className="themes__name">{name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
