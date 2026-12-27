/** The board as the admin page draws it: 40 plain tiles round a square, where they stand in the game. */
import type { ReactNode } from "react";
import { BOARD, plainTileName } from "@game/shared";
import { tilePlacement } from "../board/layout.js";

export interface Cell {
  /** The strip on the side of the board's middle. */
  strip?: string;
  /** The tile's own colour. */
  back?: string;
  /** It is the one looked at. */
  chosen?: boolean;
  /** Said under the tile's name when it is pointed at. */
  says: string[];
  inside?: ReactNode;
}

/** `says`: what the picture is, for a reader who can't see it. What it shows must also stand in a table.
 *  `name`: what a tile is called, for one game in its own theme.
 *  `onPick`: a tile was pressed; a tile is too small to be the only way to pick one, so the page has a list as well. */
export const Square = ({ says, name = plainTileName, cell, onPick, children }: { says: string; name?: (index: number) => string; cell: (index: number) => Cell; onPick?: (index: number) => void; children: ReactNode }) => (
  <div className="admin__board">
    <div role="img" aria-label={says}>
      {BOARD.map(({ index }) => {
        const { row, col, side } = tilePlacement(index);
        const { strip, back, chosen, says, inside } = cell(index);
        return (
          <i key={index} className={`admin__tile admin__tile--${side}${chosen ? " admin__tile--chosen" : ""}`} style={{ gridArea: `${row} / ${col}`, background: back }} onClick={onPick && (() => onPick(index))} data-tip={[name(index), ...says].join("\n")}>
            {strip && <s style={{ background: strip }} />}
            {inside}
          </i>
        );
      })}
    </div>
    <div className="admin__middle">{children}</div>
  </div>
);
