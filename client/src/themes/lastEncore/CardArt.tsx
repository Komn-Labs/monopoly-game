import { useId } from "react";
import type { Tile } from "@game/shared";
import { cardArt, cardHeight, taxArt, type CardKind } from "./cards.js";
import { OTHER_COLORS, SET_COLORS } from "./colors.js";
import { iconName } from "./Icon.js";

const KINDS: Partial<Record<Tile["type"], CardKind>> = { chance: "ticket", chest: "case" };

function colorOf(tile: Tile): string {
  if (tile.type === "property") return SET_COLORS[tile.group];
  return tile.type in OTHER_COLORS ? OTHER_COLORS[tile.type as keyof typeof OTHER_COLORS] : OTHER_COLORS.other;
}

/** Sets whose colour is too light for white words: the name on their card is dark. */
const LIGHT: ReadonlySet<string> = new Set([SET_COLORS.lightBlue, SET_COLORS.orange, SET_COLORS.yellow]);

/** Several can be on one page, and a picture's gradients are found by their names. */
const useName = () => `le${useId().replace(/\W/g, "")}`;

/** Everything on a card but its words (cards.ts): a stage pass, a torn ticket or a flight case. */
export function CardArt({ tile, foot }: { tile: Tile; foot?: number }) {
  const id = useName();
  const kind = KINDS[tile.type] ?? "place";
  const color = colorOf(tile);
  return (
    <svg
      className={`card-art card-art--${kind} ${LIGHT.has(color) ? "card-art--light" : ""}`}
      viewBox={`0 0 436 ${cardHeight(foot)}`}
      data-icon={iconName(tile)}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: cardArt({ id, kind, name: iconName(tile), color, seed: tile.index, foot }) }}
    />
  );
}

/** Everything on the Manager's Cut card but its words. */
export function TaxArt({ foot }: { foot: boolean }) {
  const id = useName();
  return <svg className="tax-card__art" viewBox={`0 0 1104 ${foot ? 1146 : 948}`} aria-hidden dangerouslySetInnerHTML={{ __html: taxArt(id, foot) }} />;
}
