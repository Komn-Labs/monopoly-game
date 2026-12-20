import type { CSSProperties, ReactNode } from "react";
import type { Tile } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";

interface PictureCardProps {
  /** The tile whose card it is (for a drawn card, the tile of its deck). */
  tile: Tile;
  /** Its name; left out, the tile's. */
  name?: string;
  titleId?: string;
  className?: string;
  /** Printed across the picture ("Mortgaged"). */
  stamp?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** A card in a theme with pictures: the theme draws it, and the name and the words stand on it. One fixed size. */
export function PictureCard({ tile, name = tile.name, titleId, className = "", stamp, style, children }: PictureCardProps) {
  const look = useLook();
  return (
    <article className={`place-card ${className}`} style={style}>
      {look?.cardArt(tile)}
      {stamp && <span className="place-card__stamp">{stamp}</span>}
      <h2 className={`place-card__name ${name.length > 15 ? "place-card__name--long" : ""}`} id={titleId}>
        {name}
      </h2>
      <div className="place-card__body">{children}</div>
    </article>
  );
}
