/**
 * What a theme's look is made of (docs/THEMES.md). General has none: it is the
 * page as the components draw it. Any other theme gives its pictures here and
 * its colours in a style sheet under `:root[data-theme="<id>"]`, and the
 * components ask `useLook()` for them. Nothing here knows any rules.
 */
import type { ReactElement } from "react";
import type { ColorGroup, Tile } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";

export interface Look {
  /** The round coin for a piece: whole, and the empty coin with the character that jumps out of it on its turn. */
  coin: (piece: TokenName) => { whole: string; empty: string; jumping: string };
  /** The piece on the board: a strip of 8 square frames side by side. It stands on the first and plays them all while it moves. */
  figure: (piece: TokenName) => string;
  /** A piece with legs: its sheet of motions (dog/motions.ts), which it uses on the board instead of `figure`. Undefined for a piece without one. */
  motions: (piece: TokenName) => string | undefined;
  /** The icon of a tile, a building or an auction, in the colour of the text around it. */
  icon: (what: Tile | "house" | "hotel" | "auction", className?: string) => ReactElement;
  /** The sets' colours. */
  sets: Readonly<Record<ColorGroup, string>>;
  /** Everything on a tile's card but its words (dialogs/PictureCard.tsx). `foot`: the card with room for buttons at its foot. */
  cardArt: (tile: Tile, foot?: boolean) => ReactElement;
  /** The middle of the board. */
  centre: string;
}
