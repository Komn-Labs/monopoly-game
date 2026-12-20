import type { ReactNode } from "react";
import type { TaxTile } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";

interface TaxCardProps {
  /** Income Tax. */
  tile: TaxTile;
  titleId: string;
  /** Over the picture: Close on the right. */
  top?: ReactNode;
  /** The two ways to pay, inside its frame. */
  foot?: ReactNode;
  children: ReactNode;
}

/** The Income Tax card in a theme with pictures: wider than the others, with room for its two ways to pay. */
export function TaxCard({ tile, titleId, top, foot, children }: TaxCardProps) {
  const look = useLook();
  return (
    <article className={`tax-card ${foot ? "tax-card--foot" : ""}`}>
      {look?.taxArt(foot !== undefined)}
      {top && <div className="place-card__top">{top}</div>}
      <h2 className="tax-card__name" id={titleId}>
        {tile.name}
      </h2>
      <div className="tax-card__body">{children}</div>
      {foot && <div className="tax-card__foot">{foot}</div>}
    </article>
  );
}
