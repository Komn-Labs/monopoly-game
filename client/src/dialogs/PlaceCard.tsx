import { mortgageValue, unmortgageCost, type ColorGroup, type GameSettings, type OwnableTile } from "@game/shared";
import { HotelIcon, HouseIcon } from "../board/BuildingIcons.js";
import { GROUP_COLORS } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
import { GROUP_NAMES } from "./manageInfo.js";
import { rentRows } from "./tileInfo.js";

/** The sets whose band takes white writing; the others are light. Green is a shade darker than on the board, so white reads on it. */
const DARK_BANDS: Partial<Record<ColorGroup, string>> = {
  brown: GROUP_COLORS.brown,
  red: GROUP_COLORS.red,
  green: "#1f7f45",
  darkBlue: GROUP_COLORS.darkBlue,
};

interface PlaceCardProps {
  tile: OwnableTile;
  settings: GameSettings;
  titleId?: string;
  /** The rent row that applies now (see `currentRentRow`): the dark one. */
  currentRow: number | null;
  mortgaged: boolean;
  /** The picture of the place. */
  scene: string;
}

/**
 * A tile's card in a theme with pictures: the place, its name and price, every
 * rent, and what it costs to build and gives to mortgage. One fixed size.
 */
export function PlaceCard({ tile, settings, titleId, currentRow, mortgaged, scene }: PlaceCardProps) {
  const dark = tile.type === "property" ? DARK_BANDS[tile.group] : undefined;
  const band = tile.type === "property" ? { background: dark ?? GROUP_COLORS[tile.group], color: dark ? "#fff" : "#2a1a3a" } : undefined;
  const kind = tile.type === "property" ? `${GROUP_NAMES[tile.group]} set` : tile.type === "station" ? "Station" : "Utility";
  const costs = [
    { label: "Mortgage value", value: formatMoney(mortgageValue(tile)) },
    ...(tile.type === "property"
      ? [
          { label: "Each house", value: formatMoney(tile.houseCost) },
          { label: "Hotel", value: formatMoney(tile.houseCost) },
        ]
      : []),
  ];
  return (
    <article className={`place-card ${mortgaged ? "place-card--mortgaged" : ""}`}>
      <div className="place-card__picture">
        <img src={scene} alt="" draggable={false} />
        {mortgaged && <span className="place-card__stamp">Mortgaged</span>}
      </div>
      <header className="place-card__head" style={band}>
        <p className="place-card__top">
          <span>{kind}</span>
          <strong className="place-card__price">{formatMoney(tile.price)}</strong>
        </p>
        <h2 className="place-card__name" id={titleId}>
          {tile.name}
        </h2>
      </header>
      {mortgaged ? (
        <div className="place-card__back">
          <strong>No rent for now</strong>
          <p>The owner pays {formatMoney(unmortgageCost(tile))} to the bank to turn this card over again.</p>
        </div>
      ) : (
        <>
          <dl className="place-card__list">
            {rentLines(tile, settings).map((row, i) => (
              <div key={row.label} aria-current={i === currentRow ? "true" : undefined}>
                <dt>
                  <span>{row.label}</span>
                  {row.houses > 0 && (
                    <span className="place-card__houses" aria-hidden>
                      {Array.from({ length: row.houses }, (_, n) => (
                        <HouseIcon key={n} className="place-card__house" />
                      ))}
                    </span>
                  )}
                  {row.hotel && <HotelIcon className="place-card__hotel" />}
                </dt>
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
        </>
      )}
    </article>
  );
}

const BUILDING_ROWS = 5;

/** The rent rows of `rentRows`, in the same order, worded for this card and with the buildings to draw on each. */
export function rentLines(tile: OwnableTile, settings: GameSettings): { label: string; value: string; houses: number; hotel: boolean }[] {
  const rows = rentRows(tile, settings);
  if (tile.type !== "property") {
    const [one, all] = tile.type === "station" ? ["1 station", (n: number) => `${n} stations`] : ["1 utility", () => "Both utilities"];
    return rows.map((row, i) => ({ label: i === 0 ? one : all(i + 1), value: row.value.replace("dice total", "the dice"), houses: 0, hotel: false }));
  }
  const bare = rows.length - BUILDING_ROWS;
  return rows.map((row, i) => {
    const buildings = i - bare + 1;
    const hotel = buildings === BUILDING_ROWS;
    const houses = hotel ? 0 : Math.max(0, buildings);
    const label = hotel ? "Hotel" : houses > 0 ? `${houses} house${houses === 1 ? "" : "s"}` : i === 0 ? "No houses" : "Whole set, no houses";
    return { label, value: row.value, houses, hotel };
  });
}
