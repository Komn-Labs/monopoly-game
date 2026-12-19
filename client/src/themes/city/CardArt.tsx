import { useId } from "react";
import type { Tile } from "@game/shared";
import { CityIcon, iconName, placeName } from "./CityIcon.js";
import { SET_COLORS } from "./colors.js";

const PICTURES = new Map(
  Object.entries(import.meta.glob<string>("./art/cards/*.webp", { eager: true, query: "?url", import: "default" })).map(([path, url]) => [
    path.replace(/^.*\/|\.\w+$/g, ""),
    url,
  ]),
);

/** The places with a painting of their own. The others show the bay at dusk with their landmark, until they are painted. */
const PAINTED = ["amber-hill", "royal-heights", "north-station"];

const FRAMES: Partial<Record<Tile["type"], string>> = { chance: "surprise", chest: "treasure", station: "station", utility: "utility" };
const GLOWS: Partial<Record<Tile["type"], string>> = { chance: "#d0605a", chest: "#63a878" };

/** The frame a tile's card is printed on, and whether the painting is part of it. */
export function cardFrame(tile: Tile): { url: string; painted: boolean } {
  const painted = PAINTED.includes(placeName(tile));
  // The taxes and the corners share one.
  const name = painted ? placeName(tile) : tile.type === "property" ? tile.group : (FRAMES[tile.type] ?? "tax");
  const url = PICTURES.get(name);
  if (!url) throw new Error(`Model city has no card called ${name}`);
  return { url, painted };
}

/** Everything on a card but its words: the picture, the gold frame, and the tile's icon in a gold ring. */
export function CardArt({ tile }: { tile: Tile }) {
  const frame = cardFrame(tile);
  const glow = tile.type === "property" ? SET_COLORS[tile.group] : (GLOWS[tile.type] ?? "#c98a6a");
  return (
    <div className="card-art" aria-hidden>
      <div className="card-art__picture">
        {!frame.painted && <Dusk icon={iconName(tile)} glow={glow} seed={tile.index + 3} />}
        <img className="card-art__frame" src={frame.url} alt="" draggable={false} />
      </div>
      {placeName(tile) === "north-station" && <img className="card-art__spire" src={PICTURES.get("spire")} alt="" draggable={false} />}
      <span className="card-art__badge">
        <CityIcon name={iconName(tile)} />
      </span>
    </div>
  );
}

const times = <T,>(n: number, draw: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => draw(i));

/** The bay at dusk, as in the paintings, with the tile's landmark lit on the headland. `seed` moves the hills, stars and lights. */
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
