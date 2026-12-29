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
import { PIECES, PIECE_NAMES } from "./pieceArt.js";
import boardFrame from "./art/board-frame.svg?url";
import centre from "./art/centre.svg?url";
import roomBoard from "./art/room/board.webp?url";
import roomButton from "./art/room/button.webp?url";
import roomPicture from "./art/room/picture.webp?url";

/** The pieces' pictures (pieceArt.ts makes them), by "coins/coin-dog". Files of their own, however small: a phone, which never shows them, doesn't fetch them inside the script. */
const ART = new Map(
  Object.entries(import.meta.glob<string>("./art/{coins,figures}/*.svg", { eager: true, query: "?url&no-inline", import: "default" })).map(([path, url]) => [path.replace(/^\.\/art\/|\.svg$/g, ""), url]),
);

function art(name: string): string {
  const url = ART.get(name);
  if (!url) throw new Error(`Last Encore has no picture called ${name}`);
  return url;
}

export const LAST_ENCORE: Look = {
  coin: (piece) => ({ whole: art(`coins/coin-${piece}`), empty: art(`coins/empty-${piece}`), jumping: art(`coins/pop-${piece}`) }),
  figure: (piece) => art(`figures/${piece}`),
  // Instruments have no legs: each plays its strip of frames as it moves.
  motions: () => undefined,
  // Every strip has its foot at the same height (pieceArt.ts).
  onStand: () => ({ width: 74, top: 13.4 }),
  pieceName: (piece) => PIECES[piece].name,
  // The signs that belong to no theme (an auction, a mortgage, a trade) are Model city's.
  icon: (what, className) => {
    const name = typeof what === "string" ? what : iconName(what);
    return name in ICONS ? <EncoreIcon name={name} className={className} /> : CITY.icon(what, className);
  },
  sets: SET_COLORS,
  kinds: { station: "#9aa3b2", utility: "#1fb6ff" },
  cardArt: (tile, foot) => <CardArt tile={tile} foot={foot} />,
  taxArt: (foot) => <TaxArt foot={foot} />,
  centre,
  pictures: [boardFrame, centre, ...PIECE_NAMES.map((piece) => art(`coins/coin-${piece}`))],
  piecePictures: (piece) => [art(`figures/${piece}`), art(`coins/empty-${piece}`), art(`coins/pop-${piece}`)],
  laterPictures: CITY.laterPictures,
  fetches: CITY.fetches,
  room: { board: roomBoard, picture: roomPicture, button: roomButton },
};
