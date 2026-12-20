import { useId } from "react";

/** How high the card is, in its own units (it is 1104 wide): with the two buttons at its foot, and without. */
const HIGH = { foot: 1146, plain: 948 };

const STARS: [number, number, number][] = [
  [140, 64, 4], [82, 108, 4], [184, 116, 4], [325, 66, 5], [294, 142, 6], [241, 98, 2], [381, 110, 3], [66, 178, 2], [221, 183, 3],
  [330, 204, 3], [382, 179, 2], [773, 75, 4], [839, 105, 6], [768, 166, 5], [897, 66, 2], [967, 60, 4], [950, 134, 5], [1033, 109, 3],
  [841, 181, 2], [904, 188, 3], [1002, 181, 2], [796, 216, 2],
];
const LAMPS = [51, 319, 371, 742, 795, 1061];
/** Where a light on the shore shines on the water: its middle, and how wide it is. */
const SHINE: [number, number][] = [[128, 60], [319, 50], [428, 56], [590, 70], [684, 56], [795, 50], [1010, 60]];
/** The round title band, with the gold line around it. */
const BAND = "M24 538 C24 486 58 468 118 458 Q330 424 552 424 Q774 424 986 458 C1046 468 1080 486 1080 538 V548 Q1080 567 1060 567 H44 Q24 567 24 548Z";

function Palm({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-4 0 Q2 -44 -3 -84 H3 Q8 -44 5 0Z" />
      <path d="M0 -82 Q-18 -98 -38 -78 Q-18 -88 0 -82 Q-30 -82 -32 -54 Q-18 -76 0 -82 Q18 -100 38 -78 Q20 -88 0 -82 Q28 -82 30 -54 Q18 -76 0 -82 Q-4 -104 -22 -108 Q-4 -112 2 -90 Q10 -108 26 -106 Q8 -102 0 -82Z" />
    </g>
  );
}

/**
 * The Income Tax card (the owner's picture, 20 December 2026), everything on it
 * but its words: the harbour at night in gold, a glowing bill over the bridge,
 * the green title band, the paper, and green at the foot for the two buttons.
 */
export function TaxArt({ foot }: { foot: boolean }) {
  const id = useId();
  const use = (name: string) => `url(#${id}${name})`;
  const high = foot ? HIGH.foot : HIGH.plain;
  return (
    <svg className="tax-card__art" viewBox={`0 0 1104 ${high}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b1758" />
          <stop offset="0.45" stopColor="#4b2391" />
          <stop offset="0.75" stopColor="#a53aa0" />
          <stop offset="1" stopColor="#ee5a86" />
        </linearGradient>
        <radialGradient id={`${id}sun`}>
          <stop offset="0" stopColor="#ffc25e" />
          <stop offset="0.45" stopColor="#ff8a52" stopOpacity="0.65" />
          <stop offset="1" stopColor="#f0567f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a4580" />
          <stop offset="0.6" stopColor="#0a3350" />
          <stop offset="1" stopColor="#062a3c" />
        </linearGradient>
        <linearGradient id={`${id}lit`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe9a0" />
          <stop offset="1" stopColor="#f3a93f" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0ad" />
          <stop offset="0.2" stopColor="#eda92f" />
          <stop offset="0.45" stopColor="#ffdf7e" />
          <stop offset="0.7" stopColor="#d98e1e" />
          <stop offset="1" stopColor="#ffe48c" />
        </linearGradient>
        <linearGradient id={`${id}green`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#00513a" />
          <stop offset="1" stopColor="#00372a" />
        </linearGradient>
        <filter id={`${id}glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="13" />
        </filter>
        <clipPath id={`${id}card`}>
          <rect x="10" y="10" width="1084" height={high - 20} rx="94" />
        </clipPath>
      </defs>

      <g clipPath={use("card")}>
        <rect width="1104" height="378" fill={use("sky")} />
        <ellipse cx="552" cy="366" rx="390" ry="200" fill={use("sun")} />
        <g fill="#fff3d6">
          {STARS.map(([x, y, r]) => (
            <circle key={x} cx={x} cy={y} r={r} />
          ))}
        </g>
        <path d="M0 264 Q70 236 160 268 Q230 254 300 290 Q400 312 470 372 H0Z" fill="#3a1d68" />
        <path d="M1104 238 Q1010 222 930 272 Q880 292 830 300 Q700 320 640 372 H1104Z" fill="#3a1d68" />

        <rect y="376" width="1104" height="200" fill={use("sea")} />
        <g fill="#ffbf57">
          {SHINE.map(([x, wide]) =>
            [0, 1, 2, 3].map((i) => (
              <ellipse key={`${x} ${i}`} cx={x + (i % 2 ? 5 : -4)} cy={386 + i * 11} rx={(wide / 2) * (1 - i * 0.18)} ry="2.6" opacity={0.95 - i * 0.2} />
            )),
          )}
        </g>

        {/* The shore and the bridge. */}
        <g fill={use("lit")}>
          <path d="M20 364 H376 Q420 362 452 350 Q552 334 652 350 Q684 362 728 364 H1090 V377 H690 Q640 352 552 350 Q464 352 414 377 H20Z" />
        </g>
        <path d="M434 377 Q468 356 552 355 Q636 356 670 377 H620 Q552 344 484 377Z" fill="#6b2a6d" />
        <path d="M434 377 Q458 360 494 364 M610 364 Q646 360 670 377" stroke="#f3a93f" strokeWidth="4" fill="none" />

        {/* The tower with two palms, the lighthouse, and two houses: lit edges on dark walls. */}
        <g fill="#4a2467" stroke={use("lit")} strokeWidth="5" strokeLinejoin="round">
          <path d="M117 208 L126 168 L135 208Z" fill={use("lit")} stroke="none" />
          <path d="M107 238 V210 H145 V238Z M94 270 V238 H158 V270Z M81 364 V270 H171 V364Z" />
          <path d="M856 364 L866 260 H886 L897 364Z M864 258 V242 H888 V258Z" />
          <path d="M858 242 L876 226 L895 242Z M860 258 H893" fill={use("lit")} />
          <path d="M926 364 V324 H972 V364Z M978 364 V282 H1046 V364Z" />
          <path d="M922 324 L948 298 L976 324Z M976 282 V270 H1048 V282Z" fill={use("lit")} />
        </g>
        <g fill="#ffd877">
          <path d="M108 364 V332 Q108 312 126 312 Q144 312 144 332 V364Z M994 364 V346 Q994 328 1010 328 Q1026 328 1026 346 V364Z" />
          <path d="M117 232 V222 h6 v10z M130 232 V222 h6 v10z M106 264 V250 h7 v14z M122 264 V250 h7 v14z M139 264 V250 h7 v14z M97 302 V284 h8 v18z M147 302 V284 h8 v18z" />
          <path d="M869 254 V246 h14 v8z M873 290 V276 h6 v14z M872 322 V308 h8 v14z M938 344 V332 h7 v12z M953 344 V332 h7 v12z" />
          <path d="M986 314 V300 h7 v14z M1001 314 V300 h7 v14z M1016 314 V300 h7 v14z M1031 314 V300 h7 v14z" />
        </g>
        <g fill={use("lit")}>
          <Palm x={211} y={364} size={1} />
          <Palm x={261} y={364} size={0.72} />
          {LAMPS.map((x) => (
            <path key={x} d={`M${x - 2} 364 V346 H${x - 7} V330 H${x + 7} V346 H${x + 2} V364Z`} />
          ))}
        </g>
        <g fill={use("sun")} opacity="0.75">
          {LAMPS.map((x) => (
            <circle key={x} cx={x} cy="338" r="26" />
          ))}
          <circle cx="876" cy="250" r="34" />
        </g>

        {/* The bill: its glow, then its lines. */}
        {[true, false].map((glow) => (
          <g key={String(glow)} fill="none" stroke={glow ? "#ff9d3c" : "#ffe68d"} strokeWidth={glow ? 26 : 15} strokeLinecap="round" strokeLinejoin="round" filter={glow ? use("glow") : undefined}>
            <path d="M446 318 V82 Q446 65 463 65 H645 Q662 65 662 82 V318 L626 296 L602 317 L577 296 L553 317 L529 296 L505 317 L481 296Z" fill={glow ? "none" : "#2a1552"} fillOpacity="0.45" />
            <path d="M490 107 H619 M490 141 H603 M519 270 L595 181" />
            <circle cx="524" cy="198" r="19" />
            <circle cx="591" cy="251" r="19" />
          </g>
        ))}

        {/* The little boat in front of the bridge. */}
        <path d="M552 350 Q534 384 530 396 H552Z M558 356 Q576 380 580 396 H558Z M526 400 H583 L574 409 H536Z" fill="#ffdc85" />

        <path d={`M0 548 H1104 V${high} H0Z`} fill="#fdeecb" />
        {foot && <path d="M0 912 H1104 V1146 H0Z" fill={use("green")} />}
        {foot && <rect y="907" width="1104" height="8" fill={use("gold")} />}

        <path d={BAND} fill={use("green")} stroke="#8a560f" strokeWidth="13" />
        <path d={BAND} fill="none" stroke={use("gold")} strokeWidth="9" />
      </g>

      {/* The frame: two gold rods with a dark line between them. */}
      <g fill="none">
        {([
          ["#8a560f", 22, 11],
          [use("gold"), 18, 11],
          ["#7c4a0b", 3, 11],
          ["#fff6c9", 1.6, 6],
        ] as const).map(([stroke, wide, at]) => (
          <rect key={`${stroke}${wide}`} x={at} y={at} width={1104 - at * 2} height={high - at * 2} rx={105 - at} stroke={stroke} strokeWidth={wide} />
        ))}
      </g>
    </svg>
  );
}
