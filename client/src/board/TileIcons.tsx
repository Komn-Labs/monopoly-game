import type { ReactNode } from "react";
import type { Tile } from "@game/shared";
import { tileIcon } from "./theme.js";

/**
 * Drawn icons for the special tiles, in the same bold style as the houses: flat
 * colours under a dark outline, so they read at a glance when small. They
 * replace the emoji (which look different on every computer). All our own art.
 */
const INK = "#1f2330";
const LINE = { stroke: INK, strokeWidth: 1.5, strokeLinejoin: "round", strokeLinecap: "round" } as const;

type Drawn = "start" | "holiday" | "station" | "power" | "water" | "incomeTax" | "luxuryTax" | "chance" | "chest";

const DRAWINGS: Record<Drawn, ReactNode> = {
  start: (
    <>
      <circle cx="12" cy="12" r="10.2" fill="#2ea45a" {...LINE} />
      <path d="M5.5 12 H15 M11.5 7 L17 12 L11.5 17" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  holiday: (
    <>
      <circle cx="19" cy="5.5" r="3.2" fill="#f3d02c" {...LINE} strokeWidth="1.2" />
      <path d="M12 21.5 L12.8 8.5" fill="none" {...LINE} strokeWidth="1.8" />
      <path d="M2.5 11 A9.5 8 0 0 1 22 9.5 Z" fill="#e5383b" {...LINE} />
      <path d="M8 10.4 Q8.8 5.2 11.8 3.7 M15 10 Q15.2 5.6 12.8 3.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M3 21.5 H21" fill="none" stroke="#e0b46a" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  station: (
    <>
      <path d="M5 4.5 Q5 2.5 7 2.5 H17 Q19 2.5 19 4.5 V17.5 H5 Z" fill="#2f5bd3" {...LINE} />
      <rect x="7.5" y="5" width="9" height="6" rx="1.2" fill="#dff1ff" {...LINE} strokeWidth="1.2" />
      <path d="M12 5 V11" fill="none" stroke={INK} strokeWidth="1.2" />
      <circle cx="8.6" cy="14.2" r="1.3" fill="#f3d02c" stroke={INK} strokeWidth="0.9" />
      <circle cx="15.4" cy="14.2" r="1.3" fill="#f3d02c" stroke={INK} strokeWidth="0.9" />
      <path d="M7 17.5 L4.5 21.5 M17 17.5 L19.5 21.5 M3.5 21.5 H20.5" fill="none" {...LINE} />
    </>
  ),
  power: (
    <path d="M13.6 1.5 L4.5 13.4 H10.6 L9.2 22.5 L19.5 9.8 H13.3 Z" fill="#f3d02c" {...LINE} />
  ),
  water: (
    <>
      <path d="M12 2 C12 2 4.8 10 4.8 14.6 A7.2 7.2 0 0 0 19.2 14.6 C19.2 10 12 2 12 2 Z" fill="#3aa0e8" {...LINE} />
      <path d="M8.6 14.5 A3.6 3.6 0 0 0 11.6 18.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  incomeTax: (
    <>
      <path d="M5 2.5 H19 V21.5 L16.3 19.6 L14 21.5 L11.7 19.6 L9.3 21.5 L7.6 20 L5 21.5 Z" fill="#fff8ec" {...LINE} />
      <path d="M8.5 15.8 L15.5 7.4" fill="none" stroke="#e5383b" strokeWidth="2" strokeLinecap="round" />
      <circle cx="9" cy="8.4" r="1.4" fill="none" stroke="#e5383b" strokeWidth="1.6" />
      <circle cx="15" cy="14.8" r="1.4" fill="none" stroke="#e5383b" strokeWidth="1.6" />
    </>
  ),
  luxuryTax: (
    <>
      <path d="M12 7.5 L9 4 H15 Z" fill="#8fe3ff" {...LINE} strokeWidth="1.2" />
      <path d="M9 4 L7.4 6.6 L12 11 L16.6 6.6 L15 4" fill="#8fe3ff" {...LINE} strokeWidth="1.2" />
      <circle cx="12" cy="16.2" r="5.4" fill="none" stroke={INK} strokeWidth="4.6" />
      <circle cx="12" cy="16.2" r="5.4" fill="none" stroke="#f3c13a" strokeWidth="2.4" />
    </>
  ),
  chance: (
    <>
      <circle cx="12" cy="12" r="10.2" fill="#8b5cf6" {...LINE} />
      <path d="M8.6 9.4 Q8.6 5.6 12 5.6 Q15.6 5.6 15.6 9 Q15.6 11 13.5 12.2 Q12 13 12 14.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="18.2" r="1.6" fill="#fff" />
    </>
  ),
  chest: (
    <>
      <path d="M3 10.5 Q3 4 12 4 Q21 4 21 10.5 Z" fill="#b9793a" {...LINE} />
      <rect x="3" y="10.5" width="18" height="10" rx="1.4" fill="#9a6538" {...LINE} />
      <path d="M3 10.5 H21 M8 4.4 V20.5 M16 4.4 V20.5" fill="none" stroke={INK} strokeWidth="1.2" />
      <rect x="10.2" y="9" width="3.6" height="4.6" rx="0.9" fill="#f3d02c" {...LINE} strokeWidth="1.2" />
    </>
  ),
};

function drawnFor(tile: Tile): Drawn | null {
  switch (tile.type) {
    case "start":
      return "start";
    case "holiday":
      return "holiday";
    case "station":
      return "station";
    case "utility":
      return tile.kind === "power" ? "power" : "water";
    case "tax":
      return tile.percent !== undefined ? "incomeTax" : "luxuryTax";
    case "chance":
      return "chance";
    case "chest":
      return "chest";
    default:
      return null;
  }
}

/**
 * The icon of a tile, drawn and sized 1em, or null for a property. The Jail and
 * Go to Jail corners keep their own drawings on the board (Tile.tsx), so here
 * they fall back to the text icon.
 */
export function TileGlyph({ tile, className = "glyph" }: { tile: Tile; className?: string }) {
  const drawn = drawnFor(tile);
  if (drawn) {
    return (
      <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>
        {DRAWINGS[drawn]}
      </svg>
    );
  }
  const text = tileIcon(tile);
  return text ? (
    <span className={className} aria-hidden>
      {text}
    </span>
  ) : null;
}
