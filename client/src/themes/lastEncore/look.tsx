/**
 * Last Encore: the world tour of the band Neon Talons (docs/THEMES.md, sections 4 to 6). A dark stage lit in orange and
 * electric blue, with metal edges and Rivet, their chrome raven. Every picture is a drawing of our own, in code or as
 * an SVG file; the colours are in lastEncore.css.
 */
import { CITY } from "../city/look.js";
import type { Look } from "../look.js";
import { CardArt, TaxArt } from "./CardArt.js";
import { SET_COLORS } from "./colors.js";
import { EncoreIcon, iconName } from "./Icon.js";
import { ICONS } from "./icons.js";
import boardFrame from "./art/board-frame.svg?url";
import centre from "./art/centre.svg?url";

export const LAST_ENCORE: Look = {
  // The pieces come in 10.7: until then they are Model city's, and so are the signs that belong to no theme.
  ...CITY,
  icon: (what, className) => {
    const name = typeof what === "string" ? what : iconName(what);
    return name in ICONS ? <EncoreIcon name={name} className={className} /> : CITY.icon(what, className);
  },
  sets: SET_COLORS,
  kinds: { station: "#9aa3b2", utility: "#1fb6ff" },
  cardArt: (tile, foot) => <CardArt tile={tile} foot={foot} />,
  taxArt: (foot) => <TaxArt foot={foot} />,
  centre,
  pictures: [boardFrame, centre, ...CITY.pictures],
};
