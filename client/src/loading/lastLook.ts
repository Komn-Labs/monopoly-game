/**
 * The theme of the last game or room seen in this browser. Before a page knows
 * the theme (it is loading, or getting back into a game), it uses this one, so
 * a returning player waits in their own theme. (The loader in `index.html`,
 * shown before the scripts arrive, is always in Model city, the only theme now.)
 */
import { DEFAULT_THEME, isThemeId, type ThemeId } from "@game/shared";

export const LAST_THEME_KEY = "boardGame.lastTheme";

export function rememberLook(theme: ThemeId): void {
  try {
    localStorage.setItem(LAST_THEME_KEY, theme);
  } catch {
    // Storage may be off (private windows, settings): the default does.
  }
}

export function lastLook(): ThemeId {
  try {
    const saved = localStorage.getItem(LAST_THEME_KEY);
    return saved !== null && isThemeId(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}
