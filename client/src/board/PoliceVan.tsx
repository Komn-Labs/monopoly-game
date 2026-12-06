import type { Player } from "@game/shared";
import type { Heading } from "../game/policeVan.js";

interface PoliceVanProps {
  heading: Heading;
  /** The player being taken to jail, seen through the barred back window. */
  carrying?: Player;
}

/**
 * A police van with flashing red and blue lights, drawn with depth: from the
 * side (roof and nose showing) when it drives left or right, from the back
 * when it drives up the board (away from you) and from the front when it
 * comes down. It bounces a little as it drives.
 */
export function PoliceVan({ heading, carrying }: PoliceVanProps) {
  const view = heading === "up" ? "back" : heading === "down" ? "front" : "side";
  return (
    <div className={`van van--${view} ${heading === "left" ? "van--flip" : ""}`} data-heading={heading} aria-hidden>
      <div className="van__ride">
        {view === "side" ? <SideView carrying={carrying} /> : view === "back" ? <BackView carrying={carrying} /> : <FrontView carrying={carrying} />}
      </div>
    </div>
  );
}

/** Shared paints: the body's light-to-shade gradient, glass and the light bar's glow. */
function Paints({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.6" stopColor="#e7ebf2" />
        <stop offset="1" stopColor="#b9c2d0" />
      </linearGradient>
      <linearGradient id={`${id}-side`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#cfd6e2" />
        <stop offset="1" stopColor="#9aa4b6" />
      </linearGradient>
      <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#d6ecff" />
        <stop offset="0.5" stopColor="#7fb5e8" />
        <stop offset="1" stopColor="#3f6fa8" />
      </linearGradient>
      <radialGradient id={`${id}-red`}>
        <stop offset="0" stopColor="#ff4d4d" stopOpacity="0.9" />
        <stop offset="1" stopColor="#ff4d4d" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-blue`}>
        <stop offset="0" stopColor="#3d7bff" stopOpacity="0.9" />
        <stop offset="1" stopColor="#3d7bff" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** Two flashing lights on a dark bar, with glows that take turns. */
function LightBar({ id, x, y, w }: { id: string; x: number; y: number; w: number }) {
  const half = w / 2;
  return (
    <g>
      <circle className="van__glow van__glow--red" cx={x + half / 2} cy={y + 1.5} r={w * 0.75} fill={`url(#${id}-red)`} />
      <circle className="van__glow van__glow--blue" cx={x + half * 1.5} cy={y + 1.5} r={w * 0.75} fill={`url(#${id}-blue)`} />
      <rect x={x - 0.8} y={y + 2.4} width={w + 1.6} height="1.6" rx="0.6" fill="#1f2330" />
      <rect className="van__light van__light--red" x={x} y={y} width={half - 0.4} height="3" rx="1.1" />
      <rect className="van__light van__light--blue" x={x + half + 0.4} y={y} width={half - 0.4} height="3" rx="1.1" />
      <rect x={x + 0.6} y={y + 0.4} width={w - 1.2} height="0.8" rx="0.4" fill="#fff" opacity="0.55" />
    </g>
  );
}

function Wheel({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={r} ry={r} fill="#1b1e27" />
      <ellipse cx={cx} cy={cy} rx={r * 0.45} ry={r * 0.45} fill="#a9b1c2" />
      <ellipse cx={cx - r * 0.12} cy={cy - r * 0.12} rx={r * 0.18} ry={r * 0.18} fill="#e8ecf3" />
    </g>
  );
}

/** Facing right; the roof and the nose show as lit and shaded faces. */
function SideView({ carrying }: { carrying?: Player }) {
  const id = "van-side";
  return (
    <svg className="van__svg" viewBox="0 0 84 52" width="100%" height="100%">
      <Paints id={id} />
      <ellipse cx="40" cy="46" rx="36" ry="4" fill="#000" opacity="0.28" />
      {/* Roof, windscreen slope, bonnet and nose: the faces turned away from the side */}
      <path d="M6 16 L12 10 H52 L46 16 Z" fill="#f4f6fa" stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <path d="M46 16 L52 10 L63 19 L57 25 Z" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <path d="M57 25 L63 19 H70 L64 25 Z" fill="#eef1f6" stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <path d="M64 25 L70 19 V34 L64 40 Z" fill={`url(#${id}-side)`} stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <path d="M64 30 L70 24 V27 L64 33 Z" fill="#244aa8" />
      <ellipse cx="67.5" cy="26.5" rx="1.4" ry="1.8" fill="#fff6c7" stroke="#1f2330" strokeWidth="0.5" />
      {/* The side */}
      <path d="M6 16 H46 L57 25 H64 V40 H6 Z" fill={`url(#${id}-body)`} stroke="#1f2330" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="6.6" y="30" width="56.8" height="4" fill="#2f5bd3" />
      <rect x="6.6" y="34" width="56.8" height="1" fill="#1f3f91" />
      {/* Cab window */}
      <path d="M41 18.5 H45.5 L54.5 25.5 H41 Z" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="0.9" />
      {/* Barred back window, with the prisoner behind it */}
      <rect x="10" y="19" width="17" height="8" rx="1" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="0.9" />
      {carrying && <circle cx="18.5" cy="23.2" r="3.2" fill={carrying.color} stroke="#fff" strokeWidth="0.9" />}
      {[14, 18.5, 23].map((x) => (
        <line key={x} x1={x} y1="19" x2={x} y2="27" stroke="#1f2330" strokeWidth="1.1" />
      ))}
      {/* Star badge and door line */}
      <path d="M33 20 L34 22.3 L36.4 22.5 L34.6 24 L35.2 26.4 L33 25 L30.8 26.4 L31.4 24 L29.6 22.5 L32 22.3 Z" fill="#f3d02c" stroke="#1f2330" strokeWidth="0.6" />
      <line x1="39" y1="18" x2="39" y2="40" stroke="#1f2330" strokeWidth="0.6" opacity="0.5" />
      <rect x="63" y="36.5" width="3" height="3" rx="0.8" fill="#ff8a3d" />
      <LightBar id={id} x={24} y={7} w={14} />
      <Wheel cx={17} cy={40} r={5.6} />
      <Wheel cx={53} cy={40} r={5.6} />
    </svg>
  );
}

/** Driving away up the board: the back doors, with the prisoner in the barred window. */
function BackView({ carrying }: { carrying?: Player }) {
  const id = "van-back";
  return (
    <svg className="van__svg" viewBox="0 0 52 56" width="100%" height="100%">
      <Paints id={id} />
      <ellipse cx="26" cy="50" rx="23" ry="4" fill="#000" opacity="0.28" />
      <path d="M8 14 L12 9 H40 L44 14 Z" fill="#f4f6fa" stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <rect x="8" y="14" width="36" height="31" rx="2.5" fill={`url(#${id}-body)`} stroke="#1f2330" strokeWidth="1.2" />
      <rect x="8.6" y="35" width="34.8" height="3.5" fill="#2f5bd3" />
      <line x1="26" y1="15" x2="26" y2="44" stroke="#1f2330" strokeWidth="0.8" />
      <rect x="12" y="18" width="12" height="11" rx="1" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="0.9" />
      <rect x="28" y="18" width="12" height="11" rx="1" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="0.9" />
      {carrying && <circle cx="18" cy="23.5" r="3.6" fill={carrying.color} stroke="#fff" strokeWidth="0.9" />}
      {[15, 18, 21, 31, 34, 37].map((x) => (
        <line key={x} x1={x} y1="18" x2={x} y2="29" stroke="#1f2330" strokeWidth="1" />
      ))}
      <rect x="9.5" y="31" width="4" height="3" rx="0.8" fill="#e5383b" />
      <rect x="38.5" y="31" width="4" height="3" rx="0.8" fill="#e5383b" />
      <rect x="6.5" y="43" width="39" height="3.5" rx="1.5" fill="#3b4256" />
      <rect x="9" y="45.5" width="6" height="5" rx="1.5" fill="#1b1e27" />
      <rect x="37" y="45.5" width="6" height="5" rx="1.5" fill="#1b1e27" />
      <LightBar id={id} x={17} y={5.5} w={18} />
    </svg>
  );
}

/** Coming down the board towards you: windscreen (the prisoner seen through it), headlights and grille. */
function FrontView({ carrying }: { carrying?: Player }) {
  const id = "van-front";
  return (
    <svg className="van__svg" viewBox="0 0 52 56" width="100%" height="100%">
      <Paints id={id} />
      <ellipse cx="26" cy="50" rx="23" ry="4" fill="#000" opacity="0.28" />
      <path d="M9 14 L13 9 H39 L43 14 Z" fill="#f4f6fa" stroke="#1f2330" strokeWidth="1" strokeLinejoin="round" />
      <rect x="8" y="14" width="36" height="31" rx="3" fill={`url(#${id}-body)`} stroke="#1f2330" strokeWidth="1.2" />
      <path d="M11 16.5 H41 L39 28 H13 Z" fill={`url(#${id}-glass)`} stroke="#1f2330" strokeWidth="0.9" strokeLinejoin="round" />
      {carrying && <circle cx="26" cy="23" r="3.6" fill={carrying.color} stroke="#fff" strokeWidth="0.9" opacity="0.9" />}
      <path d="M14 18 L20 18 L16 26 Z" fill="#fff" opacity="0.45" />
      <rect x="8.6" y="31" width="34.8" height="3" fill="#2f5bd3" />
      <ellipse cx="13.5" cy="38" rx="3" ry="2.4" fill="#fff6c7" stroke="#1f2330" strokeWidth="0.7" />
      <ellipse cx="38.5" cy="38" rx="3" ry="2.4" fill="#fff6c7" stroke="#1f2330" strokeWidth="0.7" />
      <rect x="19" y="35.5" width="14" height="5.5" rx="1.2" fill="#2a2f3d" />
      {[22, 26, 30].map((x) => (
        <line key={x} x1={x} y1="36" x2={x} y2="40.5" stroke="#5b6275" strokeWidth="0.8" />
      ))}
      <rect x="6.5" y="43" width="39" height="3.5" rx="1.5" fill="#3b4256" />
      <rect x="9" y="45.5" width="6" height="5" rx="1.5" fill="#1b1e27" />
      <rect x="37" y="45.5" width="6" height="5" rx="1.5" fill="#1b1e27" />
      <LightBar id={id} x={17} y={5.5} w={18} />
    </svg>
  );
}
