import { useId } from "react";
import type { Tile } from "@game/shared";
import { CityIcon, iconName } from "./CityIcon.js";
import { SET_COLORS } from "./colors.js";

const PICTURES = new Map(
  Object.entries(import.meta.glob<string>("./art/cards/*.webp", { eager: true, query: "?url", import: "default" })).map(([path, url]) => [
    path.replace(/^.*\/|\.\w+$/g, ""),
    url,
  ]),
);

/** Every card's frame, to fetch before a card opens. */
export const CARD_PICTURES: readonly string[] = [...PICTURES.values()];

const FRAMES: Partial<Record<Tile["type"], string>> = { chance: "surprise", chest: "treasure", station: "station", utility: "utility" };
const GLOWS: Partial<Record<Tile["type"], string>> = { chance: "#d0605a", chest: "#63a878" };

/** The gold frame a tile's card is printed on, in its set's colour. */
export function cardFrame(tile: Tile): string {
  // The taxes and the corners share one.
  const name = tile.type === "property" ? tile.group : (FRAMES[tile.type] ?? "tax");
  const url = PICTURES.get(name);
  if (!url) throw new Error(`Model city has no card called ${name}`);
  return url;
}

/**
 * The frame is drawn 704 high. A card with buttons at its foot is made of four
 * strips of it, so its corners and gold edges keep their shape: less of the
 * picture's window, and more of the paper. `from` and `tall` are on the
 * drawing, `top` and `high` on the card.
 */
const strips = (foot: number) => [
  { from: 0, tall: 120, top: 0, high: 120 },
  { from: 160, tall: 440, top: 120, high: 440 },
  { from: 600, tall: 40, top: 560, high: foot + 4 },
  { from: 640, tall: 64, top: foot + 564, high: 64 },
];

function FootFrame({ url, foot }: { url: string; foot: number }) {
  const units = (n: number) => `calc(${n} * var(--c))`;
  return strips(foot).map(({ from, tall, top, high }, i) => {
    const stretch = high / tall;
    return (
      <span
        key={top}
        className="card-art__strip"
        style={{
          top: units(top),
          // One unit over the next strip, so no line shows between them.
          height: units(high + (i < 3 ? 1 : 0)),
          backgroundImage: `url("${url}")`,
          backgroundSize: `100% ${units(704 * stretch)}`,
          backgroundPosition: `0 ${units(-from * stretch)}`,
        }}
      />
    );
  });
}

/** Everything on a card but its words: the picture, the gold frame, and the tile's icon in a gold ring. */
export function CardArt({ tile, foot }: { tile: Tile; foot?: number }) {
  const glow = tile.type === "property" ? SET_COLORS[tile.group] : (GLOWS[tile.type] ?? "#c98a6a");
  return (
    <div className="card-art" aria-hidden>
      <div className="card-art__picture">
        <Dusk icon={iconName(tile)} glow={glow} seed={tile.index + 3} />
        {foot ? <FootFrame url={cardFrame(tile)} foot={foot} /> : <img className="card-art__frame" src={cardFrame(tile)} alt="" draggable={false} />}
      </div>
      <span className="card-art__badge">
        <CityIcon name={iconName(tile)} />
      </span>
    </div>
  );
}

const times = <T,>(n: number, draw: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => draw(i));

/** The bay at dusk, with the tile's landmark lit on the headland. `seed` moves the hills, stars and lights. */
function Dusk({ icon, glow, seed }: { icon: string; glow: string; seed: number }) {
  const sky = useId();
  const n = (i: number) => ((seed * 37 + i * 53) % 97) / 97;
  return (
    <svg className="card-art__dusk" viewBox="0 0 424 290">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14295c" />
          <stop offset="0.55" stopColor="#4c5a94" />
          <stop offset="1" stopColor={glow} />
        </linearGradient>
        <radialGradient id={`${sky}lit`}>
          <stop offset="0" stopColor="#ffd682" stopOpacity="0.42" />
          <stop offset="1" stopColor="#ffd682" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="424" height="290" fill="#0d2a4c" />
      <rect width="424" height="196" fill={`url(#${sky})`} />
      {times(9, (i) => (
        <circle key={i} cx={12 + n(i) * 400} cy={14 + n(i + 11) * 76} r={i % 3 ? 1.2 : 1.9} fill="#fff3d0" />
      ))}
      <path d={`M0 ${150 + n(1) * 14} Q70 ${120 + n(2) * 26} 150 168 T300 ${150 + n(3) * 18} T424 ${134 + n(4) * 26} V196 H0Z`} fill="#253a66" />
      {times(16, (i) => (
        <rect key={i} x={6 + n(i + 23) * 408} y={178 + n(i + 31) * 13} width="3.4" height="4" fill="#ffd27a" />
      ))}
      <g fill="#ffcf7d" opacity="0.5">
        {times(9, (i) => (
          <rect key={i} x={14 + n(i + 41) * 380} y={202 + i * 6} width={14 + n(i) * 22} height="1.8" />
        ))}
      </g>
      <path d="M62 236 Q120 206 212 206 Q304 206 362 236 Q392 250 400 290 H24 Q32 250 62 236Z" fill="#12332f" />
      <path d="M62 236 Q120 206 212 206 Q304 206 362 236" fill="none" stroke="#e9c477" strokeWidth="2" opacity="0.7" />
      <circle cx="212" cy="133" r="85" fill={`url(#${sky}lit)`} />
      <svg x="134" y="56" width="156" height="156">
        <CityIcon name={icon} className="card-art__landmark" />
      </svg>
    </svg>
  );
}
