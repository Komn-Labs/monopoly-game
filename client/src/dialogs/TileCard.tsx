import type { GameSettings, OwnableTile } from "@game/shared";
import { GROUP_COLORS } from "../board/theme.js";
import { TileGlyph } from "../board/TileIcons.js";
import { formatMoney } from "../game/format.js";
import { useLook } from "../themes/ThemeRoot.js";
import { PlaceCard } from "./PlaceCard.js";
import { rentRows, tileFootnote } from "./tileInfo.js";

const KIND_LABELS: Record<OwnableTile["type"], string> = {
  property: "Property",
  station: "Station",
  utility: "Utility",
};

/** Dark or light text, whichever reads better on `hex` (#rrggbb). */
function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return luminance > 0.55 ? "#1f2330" : "#fff";
}

interface TileCardProps {
  tile: OwnableTile;
  settings: GameSettings;
  titleId?: string;
  /** The rent row that applies now (see `currentRentRow`), highlighted. */
  currentRow?: number | null;
  /** The tile is mortgaged: a theme's card shows it turned over. */
  mortgaged?: boolean;
}

/** A tile's card: name, group colour, price and rent table. */
export function TileCard({ tile, settings, titleId, currentRow = null, mortgaged = false }: TileCardProps) {
  const look = useLook();
  const scene = look?.scene(tile);
  if (scene) return <PlaceCard tile={tile} settings={settings} titleId={titleId} currentRow={currentRow} mortgaged={mortgaged} scene={scene} />;

  const groupColor = tile.type === "property" ? GROUP_COLORS[tile.group] : null;
  const icon = tile.type === "property" ? null : <TileGlyph tile={tile} />;
  const footnote = tileFootnote(tile);

  return (
    <div className="tile-card">
      <header
        className="tile-card__head"
        style={groupColor ? { background: groupColor, color: textOn(groupColor) } : undefined}
      >
        <span className="tile-card__kind">{KIND_LABELS[tile.type]}</span>
        <h2 className="tile-card__name" id={titleId}>
          {icon} 
          {tile.name}
        </h2>
      </header>
      <p className="tile-card__price">
        Price <strong>{formatMoney(tile.price)}</strong>
      </p>
      <table className="tile-card__rent">
        <tbody>
          {rentRows(tile, settings).map((row, i) => (
            <tr
              key={row.label}
              className={i === currentRow ? "tile-card__rent-now" : undefined}
              aria-current={i === currentRow ? "true" : undefined}
            >
              <th scope="row">
                {row.label}
                {i === currentRow && <span className="tile-card__now"> · now</span>}
              </th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {footnote && <p className="tile-card__note">{footnote}</p>}
    </div>
  );
}
