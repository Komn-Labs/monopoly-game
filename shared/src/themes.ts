/**
 * Theme boards (docs/THEMES.md): a theme changes how a game looks, never its
 * rules. The engine only keeps which theme a game uses, so every browser in a
 * room shows the same one; the look itself is in the client (`client/src/themes/`).
 */

/**
 * Every theme a game can use, in the order they are offered; the first is the
 * default. Model city is the only one for now: the General look was removed on
 * 22 December 2026, and new themes come later. With one theme, the screens
 * offer no choice.
 */
export const THEMES = [{ id: "city", name: "Model city" }] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

/** The theme of a new game, unless one is chosen. */
export const DEFAULT_THEME: ThemeId = THEMES[0].id;

/** A saved game's or a room's theme, or the default if that theme no longer exists (a game saved in General). */
export const knownTheme = (value: unknown): ThemeId => (isThemeId(value) ? value : DEFAULT_THEME);
