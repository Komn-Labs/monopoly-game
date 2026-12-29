/**
 * The theme the room's game will be played in (11.10): its picture with its name,
 * and a round button for each theme. The host picks; everyone else sees what was
 * picked. Places for themes still to come are shown locked ("Soon"), so players
 * see that more are on the way. (The one-screen setup page has its own picker,
 * ThemePicker.tsx.)
 */
import { THEMES, type ThemeId } from "@game/shared";
import { PICKABLE_THEMES } from "../themes/pickable.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { RoomIcon } from "./RoomIcons.js";

/** How many places the row of theme buttons has: the themes, then "Soon". */
export const THEME_PLACES = 3;

export function RoomTheme({ value, canChange, onPick }: { value: ThemeId; canChange: boolean; onPick: (theme: ThemeId) => void }) {
  const picked = THEMES.find((theme) => theme.id === value) ?? THEMES[0];
  const soon = Math.max(0, THEME_PLACES - PICKABLE_THEMES.length);
  return (
    <section className="room-card room-theme" aria-labelledby="theme-title">
      <h2 id="theme-title">
        <RoomIcon name="board" />
        Board theme
      </h2>
      <p className="room-theme__picture" style={{ backgroundImage: `url("${LOOKS[picked.id].room.picture}")` }}>
        <strong>{picked.name}</strong>
      </p>
      <div className="room-theme__choices">
        <div className="room-theme__themes" role={canChange ? "radiogroup" : "list"} aria-labelledby="theme-title">
          {PICKABLE_THEMES.map(({ id, name }) =>
            canChange ? (
              <label key={id} className={`room-theme__choice ${id === value ? "room-theme__choice--picked" : ""}`} title={name}>
                <input type="radio" name="room-theme" value={id} checked={id === value} onChange={() => onPick(id)} aria-label={name} />
                <img src={LOOKS[id].room.button} alt="" />
              </label>
            ) : (
              <span key={id} role="listitem" className={`room-theme__choice ${id === value ? "room-theme__choice--picked" : ""}`} title={name} aria-label={name}>
                <img src={LOOKS[id].room.button} alt="" />
              </span>
            ),
          )}
        </div>
        {Array.from({ length: soon }, (_, i) => (
          <span key={`soon-${i}`} className="room-theme__soon" title="More themes are coming">
            <RoomIcon name="lock" />
            Soon
          </span>
        ))}
      </div>
    </section>
  );
}
