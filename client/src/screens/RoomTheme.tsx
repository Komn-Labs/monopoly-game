/**
 * The theme the room's game will be played in, shown as a small icon and
 * its name: the host picks, everyone else sees what was picked. The lobby
 * itself looks the same in every theme. (The one-screen setup page has its own
 * picker, ThemePicker.tsx.)
 */
import type { ReactNode } from "react";
import { THEMES, type ThemeId } from "@game/shared";

/** A small line drawing for each theme: a die for General, Model city's towers under the moon. */
const ICONS: Readonly<Record<ThemeId, ReactNode>> = {
  general: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M8.5 8.5v.01M15.5 8.5v.01M12 12v.01M8.5 15.5v.01M15.5 15.5v.01" strokeWidth="2.4" />
    </>
  ),
  city: (
    <>
      <path d="M2.5 20.5h19M4.5 20.5v-8h5M9.5 20.5v-13h6v13M15.5 13.5h4v7" />
      <path d="M12.5 11v.01M12.5 14v.01M12.5 17v.01M7 16v.01M17.5 17v.01" />
      <circle cx="19" cy="5.5" r="2" />
    </>
  ),
};

function ThemeIcon({ theme }: { theme: ThemeId }) {
  return (
    <svg className="room-theme__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[theme]}
    </svg>
  );
}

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
              <ThemeIcon theme={id} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="room-theme__picked">
          <ThemeIcon theme={picked.id} />
          <strong>{picked.name}</strong>
        </p>
      )}
    </section>
  );
}
