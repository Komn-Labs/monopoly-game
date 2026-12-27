import type { ReactNode } from "react";
import { useLook } from "../themes/ThemeRoot.js";

interface TaxCardProps {
  /** Its name in this game (`tileName`). */
  name: string;
  titleId: string;
  /** Over the picture: Close on the right. */
  top?: ReactNode;
  /** The two ways to pay, inside its frame. */
  foot?: ReactNode;
  children: ReactNode;
}

/** The Income Tax card: wider than the others, with room for its two ways to pay. */
export function TaxCard({ name, titleId, top, foot, children }: TaxCardProps) {
  const look = useLook();
  return (
    <article className={`tax-card ${foot ? "tax-card--foot" : ""}`}>
      {look.taxArt(foot !== undefined)}
      {top && <div className="place-card__top">{top}</div>}
      <h2 className="tax-card__name" id={titleId}>
        {name}
      </h2>
      <div className="tax-card__body">{children}</div>
      {foot && <div className="tax-card__foot">{foot}</div>}
    </article>
  );
}
