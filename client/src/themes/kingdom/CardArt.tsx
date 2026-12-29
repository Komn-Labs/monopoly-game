/**
 * Crownmere's cards, everything on them but their words: night-blue paper in a gold frame, the place's painting, and
 * a band in its set's colour (the owner's screens of 23 December 2026). A card is 436 wide and 704 high; its name stands
 * at 319 to 355 and its words from 364 to 678. With buttons at its foot it is 628 high and the foot more, and all under
 * the painting stands 40 higher (themes/game.css, .place-card--foot).
 */
import { useId } from "react";
import type { Tile } from "@game/shared";
import { OTHER_COLORS, SET_COLORS } from "./colors.js";
import { paintingFile, paintingOf } from "./places.js";

function bandOf(tile: Tile): string {
  if (tile.type === "property") return SET_COLORS[tile.group];
  return tile.type === "station" || tile.type === "utility" ? OTHER_COLORS[tile.type] : OTHER_COLORS.other;
}

/** Bands too light for white words: the name on them is dark. */
const PALE: ReadonlySet<string> = new Set([SET_COLORS.lightBlue, SET_COLORS.orange, SET_COLORS.yellow, OTHER_COLORS.station]);

/** Several can be on one page, and a picture's gradients are found by their names. */
const useName = () => `km${useId().replace(/\W/g, "")}`;

function Gold({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#f6dc93" />
      <stop offset="0.4" stopColor="#a87a2c" />
      <stop offset="0.6" stopColor="#f2c558" />
      <stop offset="1" stopColor="#7a5420" />
    </linearGradient>
  );
}

/** The same small flourish in each corner of a frame. `size` is its scale. */
function Corners({ wide, high, at, size, gold }: { wide: number; high: number; at: number; size: number; gold: string }) {
  const turns = [`translate(${at} ${at})`, `translate(${wide - at} ${at}) scale(-1 1)`, `translate(${at} ${high - at}) scale(1 -1)`, `translate(${wide - at} ${high - at}) scale(-1 -1)`];
  return turns.map((turn) => (
    <g key={turn} transform={`${turn} scale(${size})`}>
      <path d="M0 0H30Q12 4 9 9T0 30Z" fill={gold} stroke="#3c270a" strokeWidth="1" />
      <path d="M11 11Q24 12 25 21Q17 25 13 19M11 11Q12 24 21 25" fill="none" stroke={gold} strokeWidth="2.4" strokeLinecap="round" />
    </g>
  ));
}

export function CardArt({ tile, foot }: { tile: Tile; foot?: number }) {
  const id = useName();
  const gold = `url(#${id}g)`;
  const up = foot ? 40 : 0;
  const high = foot ? 628 + foot : 704;
  /** Where the band with the name is; the painting is over it. */
  const [band, under] = [312 - up, 362 - up];
  const color = bandOf(tile);
  const picture = paintingFile(paintingOf(tile));
  const size = 344 - up;
  return (
    <svg className={`card-art card-art--kingdom ${PALE.has(color) ? "card-art--pale" : ""}`} viewBox={`0 0 436 ${high}`} data-icon={paintingOf(tile)} aria-hidden>
      <defs>
        <Gold id={`${id}g`} />
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0c1420" />
          <stop offset="0.6" stopColor="#1c3047" />
          <stop offset="1" stopColor="#0f1a26" />
        </linearGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#101a29" />
          <stop offset="1" stopColor="#0a1019" />
        </linearGradient>
        <clipPath id={`${id}w`}>
          <rect x="8" y="8" width="420" height={band - 8} rx="18" />
        </clipPath>
      </defs>
      <rect x="2" y="2" width="432" height={high - 4} rx="26" fill={`url(#${id}p)`} />
      <g className="card-art__painting" clipPath={`url(#${id}w)`}>
        <rect width="436" height={band} fill={`url(#${id}s)`} />
        {/* The same picture, wide and out of focus, is the country around it. */}
        <image href={picture} x="-150" y={-90 - up} width="736" height="480" preserveAspectRatio="none" opacity="0.6" style={{ filter: "blur(16px)" }} />
        <image href={picture} x={218 - size / 2} y={band - size + 10} width={size} height={size} />
      </g>
      <rect x="8" y={band} width="420" height={under - band} fill={color} />
      <rect x="8" y={band} width="420" height="16" fill="#fff" opacity="0.13" />
      <path d={`M8 ${band}H428M8 ${under}H428`} stroke={gold} strokeWidth="4" />
      <rect x="6.5" y="6.5" width="423" height={high - 13} rx="22" fill="none" stroke={gold} strokeWidth="9" />
      <rect x="1.5" y="1.5" width="433" height={high - 3} rx="27" fill="none" stroke="#2a1b06" strokeWidth="2" />
      <rect x="12" y="12" width="412" height={high - 24} rx="17" fill="none" stroke="#2a1b06" strokeWidth="1.6" />
      {!foot && <Corners wide={436} high={high} at={15} size={0.8} gold={gold} />}
    </svg>
  );
}

/** The King's Tallage, 1104 wide: a sealed scroll on the king's table. Its name stands at 447 to 553, its words from 574 to 906, its two buttons from 936 to 1084. */
export function TaxArt({ foot }: { foot: boolean }) {
  const id = useName();
  const gold = `url(#${id}g)`;
  const high = foot ? 1146 : 948;
  return (
    <svg className="tax-card__art" viewBox={`0 0 1104 ${high}`} aria-hidden>
      <defs>
        <Gold id={`${id}g`} />
        <radialGradient id={`${id}l`} cx="0.5" cy="0.55" r="0.6">
          <stop offset="0" stopColor="#3a5876" />
          <stop offset="0.55" stopColor="#1a2c42" />
          <stop offset="1" stopColor="#0b121d" />
        </radialGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#101a29" />
          <stop offset="1" stopColor="#0a1019" />
        </linearGradient>
        <clipPath id={`${id}w`}>
          <rect x="14" y="14" width="1076" height={high - 28} rx="56" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}w)`}>
        <rect width="1104" height={high} fill={`url(#${id}p)`} />
        <rect width="1104" height="440" fill={`url(#${id}l)`} />
        {([[232, "chest", 230], [872, "crown", 230]] as const).map(([x, name, size]) => (
          <image key={name} href={paintingFile(name)} x={x - size / 2} y={326 - size * 0.62} width={size} height={size} opacity="0.55" />
        ))}
        <image href={paintingFile("scroll")} x="332" y="-10" width="440" height="440" />
        <rect y="436" width="1104" height="130" fill="#7c1a1c" />
        <rect y="436" width="1104" height="34" fill="#fff" opacity="0.1" />
        <path d="M0 436H1104M0 566H1104" stroke={gold} strokeWidth="9" />
        {foot && <path d="M0 912H1104" stroke={gold} strokeWidth="6" />}
      </g>
      <rect x="15" y="15" width="1074" height={high - 30} rx="60" fill="none" stroke={gold} strokeWidth="20" />
      <rect x="4" y="4" width="1096" height={high - 8} rx="70" fill="none" stroke="#2a1b06" strokeWidth="4" />
      <rect x="27" y="27" width="1050" height={high - 54} rx="48" fill="none" stroke="#2a1b06" strokeWidth="4" />
      <Corners wide={1104} high={high} at={34} size={2} gold={gold} />
    </svg>
  );
}
