/** The board as the admin page draws it: 40 plain tiles round a square, where they stand in the game. */
import type { ReactNode } from "react";
import { BOARD } from "@game/shared";
import { tilePlacement } from "../board/layout.js";

export interface Cell {
  /** The strip on the side of the board's middle. */
  strip?: string;
  /** Said under the tile's name when it is pointed at. */
  says: string[];
  inside?: ReactNode;
}

/** `says`: what the picture is, for a reader who can't see it. What it shows must also stand in a table. */
export const Square = ({ says, cell, children }: { says: string; cell: (index: number) => Cell; children: ReactNode }) => (
  <div className="admin__board">
    <div role="img" aria-label={says}>
      {BOARD.map(({ index, name }) => {
        const { row, col, side } = tilePlacement(index);
        const { strip, says, inside } = cell(index);
        return (
          <i key={index} className={`admin__tile admin__tile--${side}`} style={{ gridArea: `${row} / ${col}` }} data-tip={[name, ...says].join("\n")}>
            {strip && <s style={{ background: strip }} />}
            {inside}
          </i>
        );
      })}
    </div>
    <div className="admin__middle">{children}</div>
  </div>
);
