/**
 * Crownmere: a medieval kingdom on a night-blue board with gold frames, a parchment map in its middle and a painting on
 * every place (docs/CROWNMERE.md). The pictures are the owner's board, cut into pieces by a script kept with the originals;
 * the colours are in kingdom.css.
 */
import type { TokenName } from "../../board/PlayerToken.js";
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

/** The coins and the hopping miniatures, by file. A script kept with the originals writes them (docs/CROWNMERE.md, section 5). */
const ART = import.meta.glob<string>("./art/{coins,figures}/*.webp", { eager: true, query: "?url&no-inline", import: "default" });

function art(name: string): string {
  const url = ART[`./art/${name}.webp`];
  if (!url) throw new Error(`Crownmere has no picture called ${name}`);
  return url;
}

/**
 * The knight, the queen, the wizard and the ranger, and the same four in other colours for the players whose own
 * miniatures (a dragon, a warhorse, a lion, a tower) are still to be drawn.
 */
const PIECE_NAMES: Readonly<Record<TokenName, string>> = {
  dog: "the red knight",
  cat: "the blue knight",
  car: "the green ranger",
  ship: "the orange queen",
  plane: "the purple queen",
  rocket: "the pink wizard",
  vaultor: "the teal wizard",
  vesper: "the black ranger",
};

/** Their round base stands in the middle of the top of the stand. */
const ON_STAND = { width: 80, top: 8 };

export const KINGDOM: Look = {
  coin: (piece) => ({ whole: art(`coins/coin-${piece}`), empty: art(`coins/empty-${piece}`), jumping: art(`coins/pop-${piece}`) }),
  figure: (piece) => art(`figures/${piece}`),
  // Miniatures of metal: they don't walk, they hop.
  motions: () => undefined,
  onStand: () => ON_STAND,
  pieceName: (piece) => PIECE_NAMES[piece],
  piecePictures: (piece) => [art(`figures/${piece}`), art(`coins/empty-${piece}`), art(`coins/pop-${piece}`)],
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
  pictures: [boardFrame, bone, centre, logo, ...PAINTING_FILES, ...Object.entries(ART).filter(([path]) => path.includes("/coin-")).map(([, url]) => url)],
  // The real board in 3D, with four of the miniatures on its map.
  room: { board: roomBoard, picture: roomPicture, button: roomButton },
};
