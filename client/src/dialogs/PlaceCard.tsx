import type { ReactNode } from "react";
import { counted, formatMoney, mortgageValue, tileName, unmortgageCost, wordsOf, type GameSettings, type OwnableTile } from "@game/shared";
import { capital } from "../game/words.js";
import { PictureCard } from "./PictureCard.js";
import { rentRows } from "./tileInfo.js";

interface PlaceCardProps {
  tile: OwnableTile;
  settings: GameSettings;
  titleId?: string;
  /** The rent row that applies now (see `currentRentRow`): the dark one. */
  currentRow: number | null;
  mortgaged: boolean;
  /** What else the card holds: see PictureCard. */
  foot?: ReactNode;
  footHeight?: number;
  top?: ReactNode;
  /** A line over the price, dark as the rent charged now: the highest bid of an auction. */
  lead?: { label: ReactNode; value: ReactNode };
}

/**
 * A tile's card: the place, its price, every rent,
 * and what it costs to build and gives to mortgage.
 */
export function PlaceCard({ tile, settings, titleId, currentRow, mortgaged, foot, footHeight, top, lead }: PlaceCardProps) {
  const name = tileName({ settings }, tile.index);
  const { house, hotel } = wordsOf({ settings });
  if (mortgaged) {
    return (
      <PictureCard tile={tile} name={name} titleId={titleId} className="place-card--mortgaged" stamp="Mortgaged" foot={foot} footHeight={footHeight} top={top}>
        <div className="place-card__says">
          <strong>No rent for now</strong>
          <p>The owner pays {formatMoney(unmortgageCost(tile), { settings })} to the bank to turn this card over again.</p>
        </div>
      </PictureCard>
    );
  }
  const costs = [
    ...(tile.type === "property" ? [{ label: `Each ${house.one} or ${hotel.one}`, value: formatMoney(tile.houseCost, { settings }) }] : []),
    { label: "Mortgage value", value: formatMoney(mortgageValue(tile), { settings }) },
  ];
  return (
    <PictureCard tile={tile} name={name} titleId={titleId} foot={foot} footHeight={footHeight} top={top}>
      <dl className="place-card__list">
        {lead && (
          <div className="place-card__lead" aria-live="polite">
            <dt>{lead.label}</dt>
            <dd>{lead.value}</dd>
          </div>
        )}
        <div className="place-card__price">
          <dt>Price</dt>
          <dd>{formatMoney(tile.price, { settings })}</dd>
        </div>
        {rentLines(tile, settings).map((row, i) => (
          <div key={row.label} aria-current={i === currentRow ? "true" : undefined}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <dl className="place-card__list place-card__costs">
        {costs.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </PictureCard>
  );
}

const BUILDING_ROWS = 5;

/** The rent rows of `rentRows`, in the same order, worded for this card. */
export function rentLines(tile: OwnableTile, settings: GameSettings): { label: string; value: string }[] {
  const rows = rentRows(tile, settings);
  if (tile.type !== "property") {
    const [one, all] = tile.type === "station" ? ["1 station", (n: number) => `${n} stations`] : ["1 utility", () => "Both utilities"];
    return rows.map((row, i) => ({ label: i === 0 ? one : all(i + 1), value: row.value.replace("dice total", "the dice") }));
  }
  const { house, hotel } = wordsOf({ settings });
  const bare = rows.length - BUILDING_ROWS;
  return rows.map((row, i) => {
    const houses = i - bare + 1;
    const label = houses === BUILDING_ROWS ? capital(hotel.one) : houses > 0 ? counted(houses, house) : i === 0 ? `No ${house.many}` : "Whole set";
    return { label, value: row.value };
  });
}
