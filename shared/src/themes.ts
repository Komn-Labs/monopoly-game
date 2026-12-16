/**
 * Theme boards (docs/THEMES.md): a theme changes how a game looks, never its
 * rules. The engine only keeps which theme a game uses, so every browser in a
 * room shows the same one; the look itself is in the client (`client/src/themes/`).
 */

/** Every theme a game can use, in the order they are offered. General is the game's own look and the default. */
export const THEMES = [
  { id: "general", name: "General" },
  { id: "city", name: "Model city" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}
