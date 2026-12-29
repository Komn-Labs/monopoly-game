import type { ColorGroup } from "@game/shared";

/** The sets' colours in Crownmere, taken from the owner's board picture (docs/CROWNMERE.md) and a little brighter, to be told apart when small. */
export const SET_COLORS: Record<ColorGroup, string> = {
  brown: "#8a5128",
  lightBlue: "#45a8dc",
  pink: "#bd4a96",
  orange: "#e2741b",
  red: "#c01f27",
  yellow: "#e8bb1c",
  green: "#2f8f42",
  darkBlue: "#2456b4",
};

/** The bands on the cards of what is in no set: silver for a port, iron for a mine, night blue for the rest. */
export const OTHER_COLORS = { station: "#a9b0ba", utility: "#6d747e", other: "#1d3350" } as const;
