/**
 * Which theme the game is played in: how the board, pieces, houses and cards
 * look. Online the host chooses in the waiting room and everyone sees it; on
 * one screen it is chosen on the setup page. The page behind it changes at once.
 */
import { PLAYER_COLORS, THEMES, type ThemeId } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { GROUP_COLORS } from "../board/theme.js";
import { LookOf } from "../themes/ThemeRoot.js";

/** The pieces shown on each choice: the first three colours. */
const SAMPLE = PLAYER_COLORS.slice(0, 3);

interface ThemePickerProps {
  value: ThemeId;
  /** False for everyone but the host. */
  canChange?: boolean;
  onPick: (theme: ThemeId) => void;
}

export function ThemePicker({ value, canChange = true, onPick }: ThemePickerProps) {
  return (
    <fieldset className="themes" disabled={!canChange}>
      <legend>Theme</legend>
      {!canChange && <p className="online__note">The host chooses this.</p>}
      <div className="themes__choices">
        {THEMES.map(({ id, name }) => (
          <label key={id} className={`themes__choice ${id === value ? "themes__choice--picked" : ""}`}>
            <input type="radio" name="theme" value={id} checked={id === value} onChange={() => onPick(id)} />
            {/* Drawn in that theme, whichever one the page is in. */}
            <LookOf theme={id}>
              <span className={`themes__sample themes__sample--${id}`} aria-hidden>
                <span className="themes__strip" style={{ background: GROUP_COLORS.lightBlue }}>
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
