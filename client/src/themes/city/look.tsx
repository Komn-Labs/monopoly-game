/**
 * Model city: a harbour town on a wood and gold board. Cream tiles with one
 * icon each, gold-framed cards with painted places, and 3D pieces that move.
 * The pictures are our own (docs/MODEL-CITY.md); the colours are in city.css,
 * and what is drawn with them in themes/game.css.
 */
import type { TokenName } from "../../board/PlayerToken.js";
import type { Look, Motions } from "../look.js";
import { CARD_PICTURES, CardArt } from "./CardArt.js";
import { CityIcon, iconName } from "./CityIcon.js";
import { SET_COLORS } from "./colors.js";
import { TaxArt } from "./TaxArt.js";
import catSheet from "../../cat/cat.webp?url";
import dogSheet from "../../dog/dog.webp?url";
import { VAULTOR } from "../../vaultor/cast.js";
import vaultorIdle from "../../vaultor/idle.webp?url";
import vaultorWalk from "../../vaultor/walk.webp?url";
import { VESPER } from "../../vesper/cast.js";
import vesperIdle from "../../vesper/idle.webp?url";
import vesperWalk from "../../vesper/walk.webp?url";
import vanSheet from "../../board/van/van.webp?url";
import boardFrame from "./art/board-frame.webp?url";
import centre from "./art/scenes/centre.svg?url";
import roomBoard from "./art/room/board.webp?url";
import roomButton from "./art/room/button.webp?url";
import roomPicture from "./art/room/picture.webp?url";

/**
 * The pieces with legs, and their pictures of motions. Vaultor is a big, heavy giant (the owner): he stands a third
 * taller than the others, stomps, and never jumps. Vesper is tall and stately (the owner): a little taller than the others.
 */
const MOTIONS: Partial<Record<TokenName, Motions>> = {
  dog: { kind: "sideways", sheet: dogSheet },
  cat: { kind: "sideways", sheet: catSheet },
  vaultor: { kind: "fourWays", walk: vaultorWalk, idle: vaultorIdle, cast: VAULTOR, scale: 1.3, heavy: true },
  // Her steps play a creeping spy tune, after a bad feeling as she sets off (the owner).
  vesper: {
    kind: "fourWays",
    walk: vesperWalk,
    idle: vesperIdle,
    cast: VESPER,
    // 1.15 times as tall as the others; her frames have a little more room around her than theirs (vesper.py).
    scale: 1.19,
    heavy: false,
    footsteps: { start: "creepStart", each: ["creep1", "creep2", "creep3", "creep4"] },
  },
};

/** The pieces with names of their own; the others are "the dog", "the car". */
const NAMES: Partial<Record<TokenName, string>> = { vaultor: "Vaultor", vesper: "Vesper" };

/** Vaultor is big, as on the board; Vesper is tall, her feet where the fox's were. */
const ON_STAND: Readonly<Record<TokenName, { width: number; top: number }>> = {
  dog: { width: 80, top: 8.5 },
  cat: { width: 80, top: 7.9 },
  car: { width: 72, top: 16 },
  ship: { width: 72, top: 15.6 },
  plane: { width: 72, top: 15.6 },
  rocket: { width: 78, top: 10.1 },
  vaultor: { width: 86, top: 3.2 },
  vesper: { width: 87, top: 2.6 },
};

const byName = (files: Record<string, string>): Map<string, string> =>
  new Map(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]));

const COINS = byName(import.meta.glob<string>("./art/coins/*.webp", { eager: true, query: "?url", import: "default" }));
const FIGURES = byName(import.meta.glob<string>("./art/figures/*.webp", { eager: true, query: "?url", import: "default" }));

function picture(from: Map<string, string>, name: string): string {
  const url = from.get(name);
  if (!url) throw new Error(`Model city has no picture called ${name}`);
  return url;
}

export const CITY: Look = {
  coin: (piece) => ({
    whole: picture(COINS, `coin-${piece}`),
    empty: picture(COINS, `empty-${piece}`),
    jumping: picture(COINS, `pop-${piece}`),
  }),
  figure: (piece) => picture(FIGURES, piece),
  motions: (piece) => MOTIONS[piece],
  onStand: (piece) => ON_STAND[piece],
  icon: (what, className) => <CityIcon name={typeof what === "string" ? what : iconName(what)} className={className} />,
  pieceName: (piece) => NAMES[piece] ?? `the ${piece}`,
  sets: SET_COLORS,
  kinds: { station: "#6fdcc0", utility: "#f2c65c" },
  cardArt: (tile, foot) => <CardArt tile={tile} foot={foot} />,
  taxArt: (foot) => <TaxArt foot={foot} />,
  centre,
  // Every piece's coin: they are what a player picks from.
  pictures: [boardFrame, centre, ...[...COINS].filter(([name]) => name.startsWith("coin-")).map(([, url]) => url), ...CARD_PICTURES],
  piecePictures: (piece) => [picture(FIGURES, piece), picture(COINS, `empty-${piece}`), picture(COINS, `pop-${piece}`)],
  // The police van comes when someone goes to jail.
  laterPictures: [vanSheet],
  fetches: { who: "van", coming: "🚨 Police on the way…" },
  // The real board in 3D with the harbour built in its middle (Blender: docs/MODEL-CITY.md, 11.10).
  room: { board: roomBoard, picture: roomPicture, button: roomButton },
};
