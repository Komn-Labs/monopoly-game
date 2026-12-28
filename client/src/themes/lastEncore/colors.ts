import type { ColorGroup } from "@game/shared";

/** The sets' colours in Last Encore, bright for dark tiles (docs/THEMES.md, section 6). */
export const SET_COLORS: Record<ColorGroup, string> = {
  brown: "#b5623a",
  lightBlue: "#4fd1e8",
  pink: "#ff4f9a",
  orange: "#ff9f1c",
  red: "#e5262f",
  yellow: "#ffd23f",
  green: "#27c46b",
  darkBlue: "#4461f2",
};

/** The colours of the cards and lines of what is in no set. */
export const OTHER_COLORS = { station: "#7b869c", utility: "#1787c9", chance: "#1287cc", chest: "#d9560f", other: "#d9560f" } as const;
