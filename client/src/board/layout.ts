/**
 * Where each tile sits on the 11×11 CSS grid.
 *
 * Play goes counter-clockwise from the bottom-right corner (Start):
 *   0–10  bottom row, right → left   (10 = bottom-left corner)
 *   11–19 left column, bottom → top
 *   20–30 top row, left → right       (20, 30 = top corners)
 *   31–39 right column, top → bottom
 */
export type Side = "bottom" | "left" | "top" | "right" | "corner";

export interface Placement {
  row: number; // 1-based CSS grid row
  col: number; // 1-based CSS grid column
  side: Side;
}

const CORNERS: Record<number, [row: number, col: number]> = {
  0: [11, 11],
  10: [11, 1],
  20: [1, 1],
  30: [1, 11],
};

export function tilePlacement(index: number): Placement {
  const corner = CORNERS[index];
  if (corner) return { row: corner[0], col: corner[1], side: "corner" };
  if (index < 10) return { row: 11, col: 11 - index, side: "bottom" };
  if (index < 20) return { row: 21 - index, col: 1, side: "left" };
  if (index < 30) return { row: 1, col: index - 19, side: "top" };
  return { row: index - 29, col: 11, side: "right" };
}
