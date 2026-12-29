/**
 * Crownmere: a medieval kingdom on a night-blue board with gold frames, a parchment map in its middle and a painting on
 * every place (docs/CROWNMERE.md). The pictures are the owner's board, cut into pieces by a script kept with the originals;
 * the colours are in kingdom.css.
 */
import { CITY } from "../city/look.js";
import type { Look } from "../look.js";
import { CardArt, TaxArt } from "./CardArt.js";
import { OTHER_COLORS, SET_COLORS } from "./colors.js";
import { BuildingIcon, Painting, isBuilding } from "./Icon.js";
import { PAINTING_FILES, paintingOf } from "./places.js";
import boardFrame from "./art/board-frame.svg?url&no-inline";
import bone from "./art/bone.webp?url&no-inline";
import centre from "./art/centre.webp?url&no-inline";
import jailer from "./art/jailer.webp?url&no-inline";
import logo from "./art/logo.webp?url&no-inline";
import roomBoard from "./art/room/board.webp?url&no-inline";
import roomButton from "./art/room/button.webp?url&no-inline";
import roomPicture from "./art/room/picture.webp?url&no-inline";

export const KINGDOM: Look = {
  // Model city's, until the miniatures are made (16.7).
  coin: CITY.coin,
  figure: CITY.figure,
  motions: CITY.motions,
  onStand: CITY.onStand,
  pieceName: CITY.pieceName,
  piecePictures: CITY.piecePictures,
  laterPictures: [jailer],
  fetches: { who: "jailer", coming: "⛓️ The jailer is coming…" },
  // The signs that belong to no theme (an auction, a mortgage, a trade) are Model city's.
  icon: (what, className) => {
    if (typeof what !== "string") return <Painting name={paintingOf(what)} className={className} />;
    return isBuilding(what) ? <BuildingIcon name={what} className={className} /> : CITY.icon(what, className);
  },
  sets: SET_COLORS,
  kinds: { station: OTHER_COLORS.station, utility: OTHER_COLORS.utility },
  cardArt: (tile, foot) => <CardArt tile={tile} foot={foot} />,
  taxArt: (foot) => <TaxArt foot={foot} />,
  centre,
  pictures: [boardFrame, bone, centre, logo, ...PAINTING_FILES, ...CITY.pictures.filter((url) => url.includes("coin-"))],
  // The real board in 3D, with four of the miniatures on its map.
  room: { board: roomBoard, picture: roomPicture, button: roomButton },
};
