import type { Player } from "@game/shared";
import type { Heading } from "../game/policeVan.js";

interface PoliceVanProps {
  heading: Heading;
  /** The player being taken to jail, seen through the barred back window. */
  carrying?: Player;
}

/** A police van with flashing red and blue lights, drawn facing right and turned to `heading`. */
export function PoliceVan({ heading, carrying }: PoliceVanProps) {
  return (
    <div className={`van van--${heading}`} aria-hidden>
      <svg className="van__svg" viewBox="0 0 64 38" width="100%" height="100%">
        {/* Light bar on the roof */}
        <rect x="25" y="1" width="16" height="7" rx="2" fill="#1f2330" />
        <rect className="van__light van__light--red" x="26.5" y="2.2" width="6" height="4.6" rx="1.2" />
        <rect className="van__light van__light--blue" x="33.5" y="2.2" width="6" height="4.6" rx="1.2" />
        {/* Body */}
        <path
          d="M4 8 H42 L52 17 H58 A3 3 0 0 1 61 20 V28 A2 2 0 0 1 59 30 H4 A2 2 0 0 1 2 28 V10 A2 2 0 0 1 4 8 Z"
          fill="#f8fafc"
          stroke="#1f2330"
          strokeWidth="1.6"
        />
        <rect x="2.8" y="21" width="57.4" height="4.5" fill="#2f5bd3" />
        {/* Windscreen */}
        <path d="M42.5 10.5 H41 V18 H50 Z" fill="#9cc9f5" stroke="#1f2330" strokeWidth="1.2" />
        {/* Barred back window, with the prisoner behind it */}
        <rect x="6" y="11" width="15" height="8" rx="1" fill="#9cc9f5" stroke="#1f2330" strokeWidth="1.2" />
        {carrying && <circle cx="13.5" cy="15" r="3.2" fill={carrying.color} stroke="#fff" strokeWidth="1" />}
        {[10, 13.5, 17].map((x) => (
          <line key={x} x1={x} y1="11" x2={x} y2="19" stroke="#1f2330" strokeWidth="1.1" />
        ))}
        {/* A star badge on the side */}
        <path
          d="M31 11.5 L32.2 14.2 L35 14.4 L32.8 16.2 L33.6 19 L31 17.4 L28.4 19 L29.2 16.2 L27 14.4 L29.8 14.2 Z"
          fill="#f3d02c"
          stroke="#1f2330"
          strokeWidth="0.7"
        />
        {/* Wheels */}
        {[15, 48].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="31" r="5" fill="#1f2330" />
            <circle cx={cx} cy="31" r="2" fill="#9aa1b3" />
          </g>
        ))}
      </svg>
    </div>
  );
}
