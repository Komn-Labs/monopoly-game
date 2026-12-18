/**
 * The theme the room's game will be played in, shown as the same corner of the
 * board in each: the host picks, everyone else sees what was picked. The lobby
 * itself looks the same in every theme. (The one-screen setup page has its own
 * picker, ThemePicker.tsx.)
 */
import { THEMES, type ThemeId } from "@game/shared";
import { THEME_PICTURES } from "./lobbyArt.js";

export function RoomTheme({ value, canChange, onPick }: { value: ThemeId; canChange: boolean; onPick: (theme: ThemeId) => void }) {
  const picked = THEMES.find((theme) => theme.id === value) ?? THEMES[0]!;
  return (
    <section className="sheet room-theme" aria-labelledby="theme-title">
      <h2 id="theme-title">Theme</h2>
      {canChange ? (
        <div className="room-theme__choices" role="radiogroup" aria-labelledby="theme-title">
          {THEMES.map(({ id, name }) => (
            <label key={id} className={`room-theme__choice ${id === value ? "room-theme__choice--picked" : ""}`}>
              <input type="radio" name="room-theme" value={id} checked={id === value} onChange={() => onPick(id)} />
              <img src={THEME_PICTURES[id]} alt="" width={350} height={274} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="room-theme__picked">
          <img src={THEME_PICTURES[picked.id]} alt="" width={350} height={274} />
          <strong>{picked.name}</strong>
        </p>
      )}
    </section>
  );
}
