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
  /** Buttons at the foot of the card, inside its frame. */
  foot?: ReactNode;
  /** How high the foot is, in units of the card (436 wide). */
  footHeight?: number;
  /** Over the picture: whose it is on the left, Close or the time left on the right. */
  top?: ReactNode;
  children: ReactNode;
}

/** A card in a theme with pictures: the theme draws it, and the name and the words stand on it. One fixed size, and one with buttons at its foot. */
export function PictureCard({ tile, name = tile.name, titleId, className = "", stamp, style, foot, footHeight = 104, top, children }: PictureCardProps) {
  const look = useLook();
  return (
    <article className={`place-card ${foot ? "place-card--foot" : ""} ${className}`} style={{ ...style, "--foot": footHeight } as CSSProperties}>
      {look?.cardArt(tile, foot ? footHeight : undefined)}
      {top && <div className="place-card__top">{top}</div>}
      {stamp && <span className="place-card__stamp">{stamp}</span>}
      <h2 className={`place-card__name ${name.length > 15 ? "place-card__name--long" : ""}`} id={titleId}>
        {name}
      </h2>
      <div className="place-card__body">{children}</div>
      {foot && <div className="place-card__foot">{foot}</div>}
    </article>
  );
}
