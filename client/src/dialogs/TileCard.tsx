import type { GameSettings, OwnableTile } from "@game/shared";
import { GROUP_COLORS, tileIcon } from "../board/theme.js";
import { formatMoney } from "../game/format.js";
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

/** A tile's card: name, group colour, price and rent table. */
export function TileCard({ tile, settings, titleId }: { tile: OwnableTile; settings: GameSettings; titleId?: string }) {
  const groupColor = tile.type === "property" ? GROUP_COLORS[tile.group] : null;
  const icon = tile.type === "property" ? null : tileIcon(tile);
  const footnote = tileFootnote(tile);

  return (
    <div className="tile-card">
      <header
        className="tile-card__head"
        style={groupColor ? { background: groupColor, color: textOn(groupColor) } : undefined}
      >
        <span className="tile-card__kind">{KIND_LABELS[tile.type]}</span>
        <h2 className="tile-card__name" id={titleId}>
          {icon && <span aria-hidden>{icon} </span>}
          {tile.name}
        </h2>
      </header>
      <p className="tile-card__price">
        Price <strong>{formatMoney(tile.price)}</strong>
      </p>
      <table className="tile-card__rent">
        <tbody>
          {rentRows(tile, settings).map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {footnote && <p className="tile-card__note">{footnote}</p>}
    </div>
  );
}
