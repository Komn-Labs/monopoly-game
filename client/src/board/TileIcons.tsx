import type { Tile } from "@game/shared";
import flagUrl from "../assets/icons/chequered-flag.svg";
import umbrellaUrl from "../assets/icons/beach-with-umbrella.svg";
import trainUrl from "../assets/icons/locomotive.svg";
import boltUrl from "../assets/icons/high-voltage.svg";
import dropUrl from "../assets/icons/droplet.svg";
import receiptUrl from "../assets/icons/receipt.svg";
import ringUrl from "../assets/icons/ring.svg";
import questionUrl from "../assets/icons/red-question-mark.svg";
import moneyUrl from "../assets/icons/money-bag.svg";
import { useLook } from "../themes/ThemeRoot.js";
import { tileIcon } from "./theme.js";

/**
 * Icons for the special tiles: standard 3D icons (Fluent Emoji by Microsoft,
 * MIT licence: see assets/icons/LICENSE.md). They replace the emoji, which look
 * different on every computer.
 */
function iconFor(tile: Tile): string | null {
  switch (tile.type) {
    case "start":
      return flagUrl;
    case "holiday":
      return umbrellaUrl;
    case "station":
      return trainUrl;
    case "utility":
      return tile.kind === "power" ? boltUrl : dropUrl;
    case "tax":
      return tile.percent !== undefined ? receiptUrl : ringUrl;
    case "chance":
      return questionUrl;
    case "chest":
      return moneyUrl;
    default:
      return null;
  }
}

/**
 * The icon of a tile, sized 1em, or null for a property. The Jail and Go to
 * Jail corners keep their own drawings on the board (Tile.tsx), so here they
 * fall back to the text icon. A theme may have its own icon for every tile.
 */
export function TileGlyph({ tile, className = "glyph" }: { tile: Tile; className?: string }) {
  const look = useLook();
  if (look) return look.icon(tile, className);
  const url = iconFor(tile);
  if (url) return <img className={className} src={url} alt="" draggable={false} />;
  const text = tileIcon(tile);
  return text ? (
    <span className={className} aria-hidden>
      {text}
    </span>
  ) : null;
}
