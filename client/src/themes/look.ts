/**
 * What a theme's look is made of (docs/THEMES.md). Each theme gives its
 * pictures here and its colours in a style sheet under
 * `:root[data-theme="<id>"]`, and the components ask `useLook()` for them.
 * Nothing here knows any rules.
 */
import type { ReactElement } from "react";
import type { ColorGroup, Tile, TileActionType } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";

/** What else has an icon: the buildings, an auction, what a player does with a place of their own, and the trade windows' signs. */
export type LookIcon = "house" | "hotel" | "auction" | "swap" | "send" | "coins" | "lock" | "star" | TileActionType;

export interface Look {
  /** The round coin for a piece: whole, and the empty coin with the character that jumps out of it on its turn. */
  coin: (piece: TokenName) => { whole: string; empty: string; jumping: string };
  /** The piece on the board: a strip of 8 square frames side by side. It stands on the first and plays them all while it moves. */
  figure: (piece: TokenName) => string;
  /** A piece with legs: its sheet of motions (dog/motions.ts), which it uses on the board instead of `figure`. Undefined for a piece without one. */
  motions: (piece: TokenName) => string | undefined;
  /** The icon of a tile, a building or something to do, in the colour of the text around it. */
  icon: (what: Tile | LookIcon, className?: string) => ReactElement;
  /** The sets' colours. */
  sets: Readonly<Record<ColorGroup, string>>;
  /** Everything on a tile's card but its words (dialogs/PictureCard.tsx). `foot`: how much room it has for buttons at its foot, in units of the card (436 wide); none when left out. */
  cardArt: (tile: Tile, foot?: number) => ReactElement;
  /** Everything on the Income Tax card but its words (dialogs/TaxCard.tsx). `foot`: it has its two buttons at its foot. */
  taxArt: (foot: boolean) => ReactElement;
  /** The middle of the board. */
  centre: string;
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
