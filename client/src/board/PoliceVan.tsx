import type { CSSProperties } from "react";
import type { Player } from "@game/shared";
import { VAN_COLUMNS, VAN_SHEET_ROWS, type VanPicture } from "../game/policeVan.js";
import { StillFigure } from "./Pieces.js";
import sheet from "./van/van.webp?url";

interface PoliceVanProps {
  /** Which picture of the van's sheet shows (board/van/README.md); the playback picks it (policeVan.ts). */
  picture: VanPicture;
  /** The player being taken to jail: their character rides on the roof. */
  carrying?: Player;
}

/** The police van, in the owner's pictures, with the passenger on its roof: their character alone, as it stands on the board. */
export function PoliceVan({ picture, carrying }: PoliceVanProps) {
  const style = {
    "--van-sheet": `url("${sheet}")`,
    "--van-x": `${(picture.frame / (VAN_COLUMNS - 1)) * 100}%`,
    "--van-y": `${(picture.row / (VAN_SHEET_ROWS - 1)) * 100}%`,
    "--van-columns": VAN_COLUMNS,
    "--van-rows": VAN_SHEET_ROWS,
  } as CSSProperties;
  return (
    <div className="van" data-row={picture.row} data-frame={picture.frame} style={style} aria-hidden>
      <span className="van__picture" />
      {carrying && (
        <span className="van__passenger">
          <StillFigure color={carrying.color} className="van__figure" />
        </span>
      )}
    </div>
  );
}
