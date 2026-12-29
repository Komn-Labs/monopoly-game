/**
 * What a theme's look is made of (docs/THEMES.md). Each theme gives its
 * pictures here and its colours in a style sheet of its own, as values for the
 * variables that themes/game.css draws with, and the components ask
 * `useLook()` for the pictures.
 * Nothing here knows any rules.
 */
import type { ReactElement } from "react";
import type { ColorGroup, Tile, TileActionType } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";
import type { Cast } from "../fourWays/cast.js";
import type { SoundName } from "../game/sounds.js";

/** What else has an icon: the buildings, an auction, what a player does with a place of their own, and the trade windows' signs. */
export type LookIcon = "house" | "hotel" | "auction" | "swap" | "send" | "coins" | "lock" | "star" | TileActionType;

/**
 * The pictures of a piece with legs, by how they are drawn:
 * - sideways: one sheet, seen from the side and turned over for the other way, as the
 *   dog and the cat are (dog/motions.ts);
 * - fourWays: drawn facing each of the four ways, standing still facing us, as Vaultor
 *   and Vesper are (fourWays/cast.ts): its walks and turns, what it does while it waits,
 *   and its `cast`, which says where each is and its pace. `scale`: how much bigger than
 *   the other pieces it stands. `heavy`: a heavy giant (Vaultor): each step shakes him and
 *   sounds low ("stomp" instead of "step"), and he never jumps or bounces, on the board,
 *   out of his coin or onto his stand. `footsteps`: its own sounds as it walks (Vesper), if not "step".
 */
export type Motions =
  | { kind: "sideways"; sheet: string }
  | { kind: "fourWays"; walk: string; idle: string; cast: Cast; scale: number; heavy: boolean; footsteps?: Footsteps };

/** A piece's sounds as it walks: one as it sets off, if any, then one a tile, over and over in turn. */
export interface Footsteps {
  start?: SoundName;
  each: readonly SoundName[];
}

/** What a piece with legs sounds like as it walks: a giant's stomp, its own, or a light step. */
export function footstepsOf(motions: Motions): Footsteps {
  if (motions.kind === "fourWays" && motions.footsteps) return motions.footsteps;
  return { each: [isHeavy(motions) ? "stomp" : "step"] };
}

/** A heavy giant (Vaultor): he stomps, and never jumps or bounces. */
export const isHeavy = (motions: Motions | undefined): boolean => motions?.kind === "fourWays" && motions.heavy;

/** Every picture of a piece's motions, the one it waits in first (all the waiting room needs). */
export const motionPictures = (motions: Motions): string[] => (motions.kind === "sideways" ? [motions.sheet] : [motions.idle, motions.walk]);

export interface Look {
  /** The round coin for a piece: whole, and the empty coin with the character that jumps out of it on its turn. */
  coin: (piece: TokenName) => { whole: string; empty: string; jumping: string };
  /** The piece on the board: a strip of 8 square frames side by side. It stands on the first and plays them all while it moves. */
  figure: (piece: TokenName) => string;
  /** A piece with legs: its pictures of motions, which it uses on the board instead of `figure`. Undefined for a piece without one. */
  motions: (piece: TokenName) => Motions | undefined;
  /**
   * Where a piece stands on its stand in the waiting room (stand-*.webp), as shares of the square picture: how wide
   * its square of frames is, and how far down it starts. Fitted by eye, so it stands on the stand's top.
   */
  onStand: (piece: TokenName) => { width: number; top: number };
  /** The icon of a tile, a building or something to do, in the colour of the text around it. */
  icon: (what: Tile | LookIcon, className?: string) => ReactElement;
  /** What a piece is called in words: "the dog", or Vaultor, who has a name of his own. */
  pieceName: (piece: TokenName) => string;
  /** The sets' colours. */
  sets: Readonly<Record<ColorGroup, string>>;
  /** Stations and utilities have no set: each kind has a colour of its own wherever a place stands beside others. */
  kinds: Readonly<Record<"station" | "utility", string>>;
  /** Everything on a tile's card but its words (dialogs/PictureCard.tsx). `foot`: how much room it has for buttons at its foot, in units of the card (436 wide); none when left out. */
  cardArt: (tile: Tile, foot?: number) => ReactElement;
  /** Everything on the Income Tax card but its words (dialogs/TaxCard.tsx). `foot`: it has its two buttons at its foot. */
  taxArt: (foot: boolean) => ReactElement;
  /** The middle of the board. */
  centre: string;
  /**
   * Every picture every game shows, whoever plays, to fetch before a page with a board or coins
   * opens (loading/pictures.ts), with `piecePictures` of those on it: nothing may show without its picture.
   */
  pictures: readonly string[];
  /** The still pictures of one piece that only a page with that piece on it shows. Its `motions` are big and come later. */
  piecePictures: (piece: TokenName) => readonly string[];
  /** What a game shows only later on, never in its first moments: fetched as soon as it is open. */
  laterPictures: readonly string[];
  /**
   * Who fetches a player sent to jail, and what the screen says meanwhile: the police van (board/PoliceVan.tsx) or
   * Crownmere's jailer (board/Jailer.tsx). It goes with the look on the screen: a phone draws Model city, so there it is always the van.
   */
  fetches: { who: "van" | "jailer"; coming: string };
  /** The waiting room's pictures of this theme (11.10): what the players are about to play on. */
  room: {
    /** The game's own board in 3D, over the players; see-through around it. */
    board: string;
    /** A wide picture of the theme, under its name on the theme card. */
    picture: string;
    /** A round picture: the theme's button. */
    button: string;
  };
}
