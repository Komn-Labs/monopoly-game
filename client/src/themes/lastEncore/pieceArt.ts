/**
 * Makes a piece's pictures from its one drawing (`art/pieces/`): its coin, the empty coin, the piece that jumps out of
 * it, and the strip of 8 frames it plays on the board while it moves. `npx tsx docs/last-encore/pieces.ts` writes them
 * to `art/coins/` and `art/figures/`; the page only shows those files.
 */
import { PLAYER_COLORS } from "@game/shared";
import type { TokenName } from "../../board/PlayerToken.js";

/** Which drawing each piece has here, and what it is called, in the order of the players' colours (as TOKENS is). */
export const PIECES: Readonly<Record<TokenName, { art: string; name: string }>> = {
  dog: { art: "guitar", name: "the guitar" },
  cat: { art: "drums", name: "the drum kit" },
  car: { art: "bus", name: "the tour bus" },
  ship: { art: "amplifier", name: "the amplifier" },
  plane: { art: "headphones", name: "the headphones" },
  rocket: { art: "microphone", name: "the microphone" },
  vaultor: { art: "vinyl", name: "the vinyl record" },
  vesper: { art: "rivet", name: "Rivet" },
};
export const PIECE_NAMES = Object.keys(PIECES) as TokenName[];

/** One frame of a strip, against the piece standing still: how high it is, how far it leans and stretches, how far its own part has turned, and what is around it. */
interface Frame {
  up?: number;
  lean?: number;
  tall?: number;
  turn?: number;
  around?: string;
}

const LINE = 'stroke="#0b0d14" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"';
const note = (x: number, y: number, color: string) =>
  `<g transform="translate(${x} ${y})" fill="${color}" ${LINE} paint-order="stroke"><path d="M8 0V-24L24-29V-5" fill="none" stroke-width="10"/><ellipse cx="3" cy="1" rx="7" ry="5.5"/><ellipse cx="19" cy="-4" rx="7" ry="5.5"/><path d="M8 0V-24L24-29V-5" fill="none" stroke="${color}" stroke-width="4"/></g>`;
/** Curves of sound to one side, `count` of them. */
const sound = (x: number, y: number, side: 1 | -1, count: number, color: string) =>
  Array.from({ length: count }, (_, i) => {
    const r = 9 + i * 8;
    const curve = `M${x + side * (i * 8)} ${y - r}Q${x + side * (i * 8 + 9)} ${y} ${x + side * (i * 8)} ${y + r}`;
    return `<path d="${curve}" fill="none" stroke="#0b0d14" stroke-width="8" stroke-linecap="round"/><path d="${curve}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
  }).join("");
const puff = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#c9d0dd" stroke="#0b0d14" stroke-width="3.5"/>`;
/** Short lines flying off a struck cymbal. */
const hit = (x: number, y: number) => `<path d="M${x} ${y - 9}V${y - 20}M${x - 11} ${y - 7}L${x - 18} ${y - 16}M${x + 11} ${y - 7}L${x + 18} ${y - 16}" fill="none" stroke="#ffe27a" stroke-width="4" stroke-linecap="round"/>`;

const ORANGE = "#ff8a3c";
const BLUE = "#4cc6ff";

/** What each does while it moves. The first frame is the piece standing still, and the last leads back to it. */
const FRAMES: Readonly<Record<TokenName, readonly Frame[]>> = {
  // The guitar swings, as somebody plays it.
  dog: [{}, { up: 5, lean: -7 }, { up: 14, lean: -13, around: note(24, 80, ORANGE) }, { up: 18, lean: -6, around: note(18, 62, ORANGE) }, { up: 14, lean: 5, around: note(150, 118, BLUE) }, { up: 6, lean: 10, around: note(158, 100, BLUE) }, { up: 2, lean: 5 }, { lean: 1 }],
  // The drums jump on each beat, and the cymbals are struck in turn.
  cat: [{}, { up: 8, tall: 1.04, around: hit(48, 60) }, { up: 14, tall: 1.05 }, { up: 5 }, { tall: 0.94, around: hit(152, 56) }, { up: 9, tall: 1.04 }, { up: 4 }, { tall: 0.98 }],
  // The bus bumps along the road and leaves smoke behind it.
  car: [{}, { up: 4, lean: -2, around: puff(16, 166, 6) }, { up: 10, lean: -4, around: puff(12, 160, 9) + puff(24, 170, 5) }, { up: 12, lean: -2, around: puff(13, 152, 8) + puff(20, 168, 7) }, { up: 5, lean: 1, around: puff(14, 158, 9) }, { lean: 2, tall: 0.97, around: puff(18, 166, 6) }, { up: 3 }, {}],
  // The amplifier shakes with its own sound.
  ship: [{}, { up: 3, tall: 1.03, around: sound(186, 122, 1, 1, ORANGE) + sound(14, 122, -1, 1, ORANGE) }, { up: 12, lean: -4, tall: 1.05, around: sound(184, 112, 1, 2, ORANGE) + sound(16, 112, -1, 2, ORANGE) }, { up: 16, lean: 3, tall: 1.03, around: sound(184, 108, 1, 2, BLUE) + sound(16, 108, -1, 2, BLUE) }, { up: 8, lean: -2, around: sound(186, 116, 1, 1, BLUE) + sound(14, 116, -1, 1, BLUE) }, { tall: 0.95 }, { up: 3, tall: 1.02 }, {}],
  // The headphones nod to the music.
  plane: [{}, { up: 6, lean: -6, tall: 1.03 }, { up: 16, lean: -10, tall: 1.05, around: note(88, 152, ORANGE) }, { up: 20, lean: -3, around: note(90, 136, ORANGE) }, { up: 14, lean: 7, around: note(82, 144, BLUE) }, { up: 5, lean: 10 }, { tall: 0.95, lean: 4 }, {}],
  // The microphone sways, singing.
  rocket: [{}, { up: 5, lean: -6 }, { up: 14, lean: -12, around: sound(158, 72, 1, 1, ORANGE) }, { up: 18, lean: -8, around: sound(158, 66, 1, 2, ORANGE) }, { up: 12, lean: 2, around: sound(166, 72, 1, 2, BLUE) }, { up: 4, lean: 6, around: sound(174, 80, 1, 1, BLUE) }, { lean: 3 }, {}],
  // The record turns once, and its sleeve hops along.
  vaultor: [{}, { up: 5, turn: 45, lean: -3 }, { up: 13, turn: 90, lean: -5 }, { up: 17, turn: 135, lean: -2 }, { up: 11, turn: 180, lean: 3 }, { up: 3, turn: 225, lean: 4 }, { turn: 270, tall: 0.97 }, { turn: 315 }],
  // Rivet hops and beats a wing.
  vesper: [{}, { up: 4, turn: -30, tall: 0.96 }, { up: 14, turn: -75, lean: -4, tall: 1.04 }, { up: 22, turn: -45, lean: -6 }, { up: 26, turn: 8, lean: -4 }, { up: 16, turn: -55, lean: -2 }, { up: 5, turn: -20 }, { tall: 0.97 }],
};

/** Where its own part turns: the middle of the record, and Rivet's shoulder. */
const TURNS_ABOUT: Partial<Record<TokenName, string>> = { vaultor: "122 98", vesper: "86 92" };
/** Drawn looking left, where every piece on the board looks right until it is turned over. */
const LOOKS_LEFT: ReadonlySet<TokenName> = new Set(["vesper"]);

/** A drawing taken apart: its colours, what stands, and the part that turns, which is drawn last. */
function parts(art: string): { defs: string; body: string; part: string } {
  const inside = art.replace(/^\s*<svg[^>]*>|<\/svg>\s*$/g, "").trim();
  const defs = inside.match(/<defs>([\s\S]*?)<\/defs>/)?.[1]?.trim() ?? "";
  const [body, part = ""] = inside.replace(/<defs>[\s\S]*?<\/defs>\s*/, "").split(/(?=<g id="part")/);
  return { defs, body: body!.trim(), part: part.trim() };
}

const svg = (width: number, height: number, inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${inside}\n</svg>\n`;

/** The strip of 8 square frames of a piece. */
export function figureOf(piece: TokenName, art: string): string {
  const { defs, body, part } = parts(art);
  const frames = FRAMES[piece].map(({ up = 0, lean = 0, tall = 1, turn = 0, around = "" }, i) => {
    // It stands, leans and stretches on its foot. A little smaller than its square, to have room for all it does.
    const size = 0.78;
    const across = (LOOKS_LEFT.has(piece) ? -size : size) / Math.sqrt(tall);
    const placed = `translate(100 ${184 - up}) rotate(${lean}) scale(${across.toFixed(3)} ${(size * tall).toFixed(3)}) translate(-100 -192)`;
    const turning = part && `<use href="#part" transform="rotate(${turn} ${TURNS_ABOUT[piece]})"/>`;
    return `<svg x="${200 * i}" width="200" height="200"><g transform="${placed}"><use href="#body"/>${turning}</g>${around}</svg>`;
  });
  return svg(1600, 200, `<defs>\n${defs}\n<g id="body">${body}</g>\n${part}\n</defs>\n${frames.join("\n")}`);
}

/** The coins of a piece: a round flight tag of black metal, its rim in the player's colour. */
export function coinsOf(piece: TokenName, art: string): { whole: string; empty: string; jumping: string } {
  const { defs, body, part } = parts(art);
  const color = PLAYER_COLORS[PIECE_NAMES.indexOf(piece)]!.value;
  const coin = `<circle cx="160" cy="160" r="158" fill="#0b0d14"/><circle cx="160" cy="160" r="155" fill="url(#coin-steel)"/><circle cx="160" cy="160" r="150" fill="${color}"/>
<circle cx="160" cy="160" r="150" fill="url(#coin-light)"/><circle cx="160" cy="160" r="122" fill="#0b0d14"/><circle cx="160" cy="160" r="119" fill="url(#coin-steel)"/><circle cx="160" cy="160" r="113" fill="url(#coin-dish)"/>`;
  const coinDefs = `<linearGradient id="coin-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7ff"/><stop offset=".45" stop-color="#8a94a8"/><stop offset="1" stop-color="#3a4256"/></linearGradient>
<linearGradient id="coin-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<radialGradient id="coin-dish" cx=".38" cy=".28" r=".85"><stop offset="0" stop-color="#46516b"/><stop offset="1" stop-color="#12161f"/></radialGradient>`;
  return {
    whole: svg(320, 320, `<defs>\n${defs}\n${coinDefs}\n</defs>\n${coin}\n<g transform="translate(160 162) scale(.96) translate(-100 -100)">${body}\n${part}</g>`),
    empty: svg(320, 320, `<defs>\n${coinDefs}\n</defs>\n${coin}`),
    jumping: svg(480, 480, `<defs>\n${defs}\n</defs>\n<g transform="translate(240 244) scale(1.66) translate(-100 -100)">${body}\n${part}</g>`),
  };
}
