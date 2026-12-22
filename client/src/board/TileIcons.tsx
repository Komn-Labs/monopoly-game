import type { Tile } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";

/** The theme's icon of a tile, the places too, in the colour of the text around it. */
export function TileGlyph({ tile, className = "glyph" }: { tile: Tile; className?: string }) {
  return useLook().icon(tile, className);
}
