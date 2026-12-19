/**
 * What a theme's look is made of (docs/THEMES.md). General has none: it is the
 * page as the components draw it. Any other theme gives its pictures here and
 * its colours in a style sheet under `:root[data-theme="<id>"]`, and the
 * components ask `useLook()` for them. Nothing here knows any rules.
 */
import type { CardDeck, Tile } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";

export interface Look {
  /** The round coin for a piece: whole, and the empty coin with the character that jumps out of it on its turn. */
  coin: (piece: TokenName) => { whole: string; empty: string; jumping: string };
  /** The piece on the board: a strip of 8 square frames side by side. It stands on the first and plays them all while it moves. */
  figure: (piece: TokenName) => string;
  house: string;
  hotel: string;
  /** The picture on a tile's card, if the tile has one. */
  scene: (tile: Tile) => string | undefined;
  /** The picture on a drawn card. */
  cardScene: (deck: CardDeck, cardId: number) => string;
  /** The middle of the board. */
  centre: string;
}
