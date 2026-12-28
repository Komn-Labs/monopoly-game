/**
 * The cards of the Last Encore theme, everything on them but their words: 436
 * wide and 704 high, as the game's cards are. A place's card is a stage pass in a
 * metal frame, Backstage Pass is a torn concert ticket, Merch Crate a flight case.
 * The name stands at 319 to 355, the words from 364 to 678. With buttons at its
 * foot a card is 628 high and the foot more, and all under its picture stands 40
 * higher (themes/game.css, .place-card--foot).
 */
import { OTHER_COLORS } from "./colors.js";
import { ICONS } from "./icons.js";

export type CardKind = "place" | "ticket" | "case";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** One icon as a picture inside a picture. */
export const icon = (name: string, x: number, y: number, size: number, color: string, hole: string) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="color:${color};--hole:${hole}">${ICONS[name]}</svg>`;

/** A show at night, lit in the card's colour, with the tile's landmark over the stage. `seed` moves the crowd and the lamps. */
function show(id: string, name: string, glow: string, seed: number, up: number): string {
  const n = (i: number) => ((seed * 37 + i * 53) % 97) / 97;
  const beams = [60, 140, 284, 364].map((x, i) => {
    const to = 212 + (i - 1.5) * 26 + (n(i) - 0.5) * 70;
    return `<path d="M${x - 5} ${18 + up}H${x + 5}L${to + 46} 236H${to - 46}Z" fill="url(#${id}b)"/><path d="M${x - 9} ${6 + up}H${x + 9}L${x + 12} ${20 + up}H${x - 12}Z" fill="#39435a"/>`;
  });
  const crowd = range(17).map((i) => {
    const x = 6 + i * 26 + (n(i + 7) - 0.5) * 10, y = 262 + n(i + 19) * 10;
    const hand = n(i + 31) > 0.55 ? `<path d="M${x + 13} ${y + 12}L${x + 17} ${y - 17}" stroke="#080a11" stroke-width="7" stroke-linecap="round"/>` : "";
    return `<circle cx="${x}" cy="${y}" r="10"/><rect x="${x - 16}" y="${y + 8}" width="32" height="40" rx="12"/>${hand}`;
  });
  return `<g clip-path="url(#${id}w)"><g transform="translate(0 ${-up})"><rect width="436" height="330" fill="url(#${id}n)"/>${beams.join("")}
<ellipse cx="218" cy="232" rx="190" ry="74" fill="url(#${id}l)"/><path d="M0 ${12 + up}H436" stroke="#5d6880" stroke-width="3"/>
${up ? icon(name, 156, 86, 124, "#fff7ea", "#1a2032") : icon(name, 142, 52, 152, "#fff7ea", "#1a2032")}
<path d="M58 214H378L408 240H28Z" fill="#2f3850" stroke="#0b0d14" stroke-width="3"/><path d="M28 241H408" stroke="${glow}" stroke-width="4"/><g fill="#080a11">${crowd.join("")}</g></g></g>`;
}

const rivets = (at: [number, number][], r = 5) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#eef2fa" stroke="#3a4256" stroke-width="1.6"/>`).join("");

/** `id` makes this picture's gradients its own when many are on one page. `color`: the set's. `foot`: how high its foot for buttons is, if it has one. */
export function cardArt({ id, kind, name, color, seed, foot }: { id: string; kind: CardKind; name: string; color: string; seed: number; foot?: number }): string {
  const up = foot ? 40 : 0;
  const high = cardHeight(foot);
  /** Where the coloured band with the name is. */
  const [band, under] = [312 - up, 362 - up];
  const defs = `<defs>
<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f5fb"/><stop offset=".3" stop-color="#8e99ae"/><stop offset=".55" stop-color="#d5dcea"/><stop offset=".8" stop-color="#6b768d"/><stop offset="1" stop-color="#c3ccdc"/></linearGradient>
<linearGradient id="${id}n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d111c"/><stop offset="1" stop-color="#222b45"/></linearGradient>
<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity=".1"/></linearGradient>
<radialGradient id="${id}l"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf3e2"/><stop offset="1" stop-color="#e9d9b8"/></linearGradient>
<clipPath id="${id}w">${kind === "ticket" ? `<path d="${ticket(up, high)}"/>` : `<rect x="8" y="8" width="420" height="${band}" rx="20"/>`}</clipPath></defs>`;
  const badge = (ring: string, back: string, ink: string) =>
    `<circle cx="218" cy="${274 - up}" r="42" fill="#0b0d14"/><circle cx="218" cy="${274 - up}" r="38" fill="${back}" stroke="${ring}" stroke-width="5"/>${icon(name, 193, 249 - up, 50, ink, back)}`;
  const picture = show(id, name, color, seed, up);
  const title = `<path d="M8 ${band}H428V${under}H8Z" fill="${color}"/>`;
  if (kind === "ticket") {
    const bars = `<path d="M26 646H410" stroke="#a08c66" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/><g opacity=".85">${range(34).map((i) => `<path d="M${74 + i * 8.6} 676V662" stroke="#2a2118" stroke-width="${[2, 4, 1.6, 3][(i * 7) % 4]}"/>`).join("")}</g>`;
    return `${defs}<path d="${ticket(up, high)}" fill="url(#${id}p)"/>${picture}${title}<path d="M8 ${band}H428M8 ${under}H428" stroke="#2a2118" stroke-width="2" opacity=".5"/>${foot ? "" : bars}<path d="${ticket(up, high)}" fill="none" stroke="#fff6e0" stroke-width="3"/>${badge("#fbf3e2", color, "#fff")}`;
  }
  if (kind === "case") {
    const corner = `<path d="M3 26Q3 3 26 3H84L72 34H44Q34 34 34 44V72L3 84Z" fill="url(#${id}m)" stroke="#0b0d14" stroke-width="2.5"/>${rivets([[22, 22], [60, 19], [19, 60]], 6)}`;
    const corners = ["", "translate(436 0) scale(-1 1)", `translate(0 ${high}) scale(1 -1)`, `translate(436 ${high}) scale(-1 -1)`].map((t) => `<g transform="${t}">${corner}</g>`).join("");
    const latch = (x: number) => `<g transform="translate(${x} ${337 - up})"><rect x="-22" y="-32" width="44" height="64" rx="7" fill="url(#${id}m)" stroke="#0b0d14" stroke-width="2.5"/><path d="M-10 0Q-10-15 0-15 10-15 10 0 10 15 0 15-10 15-10 0Z" fill="#2a3246" stroke="#0b0d14" stroke-width="2"/><path d="M0-12V12" stroke="#dfe5f1" stroke-width="5"/></g>`;
    return `${defs}<rect x="3" y="3" width="430" height="${high - 6}" rx="26" fill="#1a2030"/><path d="M34 ${380 - up}H402V${high - 34}H34Z" fill="#232b3f"/>
${range(8).map((i) => `<path d="M34 ${396 - up + i * 38}H402" stroke="#1b2233" stroke-width="3"/>`).join("")}
${picture}${title}<path d="M8 ${band - 1}H428M8 ${under + 1}H428" stroke="url(#${id}m)" stroke-width="7"/>
<rect x="8" y="8" width="420" height="${high - 16}" rx="22" fill="none" stroke="url(#${id}m)" stroke-width="11"/><rect x="2.5" y="2.5" width="431" height="${high - 5}" rx="27" fill="none" stroke="#0b0d14" stroke-width="2.5"/>${corners}${latch(30)}${latch(406)}${badge("#d5dcea", "#1e2434", "#fff")}`;
  }
  return `${defs}<rect x="3" y="3" width="430" height="${high - 6}" rx="26" fill="#161c2b"/><path d="M12 ${under + 4}H424V${high - 28}Q424 ${high - 12} 408 ${high - 12}H28Q12 ${high - 12} 12 ${high - 28}Z" fill="#1e2536"/>
${picture}${title}<path d="M8 ${band}H428V${band + 14}H8Z" fill="#fff" opacity=".16"/><path d="M8 ${band - 1}H428M8 ${under + 1}H428" stroke="url(#${id}m)" stroke-width="5"/>
<rect x="7" y="7" width="422" height="${high - 14}" rx="23" fill="none" stroke="url(#${id}m)" stroke-width="9"/><rect x="2.5" y="2.5" width="431" height="${high - 5}" rx="27" fill="none" stroke="#0b0d14" stroke-width="2.5"/><rect x="13" y="13" width="410" height="${high - 26}" rx="17" fill="none" stroke="#0b0d14" stroke-width="2"/>${rivets([[24, 24], [412, 24], [24, high - 24], [412, high - 24]])}${badge("#d5dcea", "#1e2434", "#fff")}`;
}

/** How high a card is, in its own units. */
export const cardHeight = (foot?: number): number => (foot ? 628 + foot : 704);

/** Where the teeth of a ticket's torn edge are, from the right. */
const TEETH = [418, 402, 388, 371, 356, 340, 322, 305, 289, 272, 254, 238, 221, 204, 188, 171, 154, 137, 120, 103, 87, 70, 53, 36, 20];

/** A ticket: a bite out of each side where it folds, and a torn edge at the foot. */
function ticket(up: number, high: number): string {
  const torn = TEETH.map((x, i) => `${x} ${high - (i % 2 ? [20, 18, 17, 19][i % 4]! : [6, 4][(i / 2) % 2]!)}`).join(" ");
  return `M22 5H414Q431 5 431 22V${322 - up}A16 16 0 0 0 431 ${354 - up}V${high - 28}L${torn} 5 ${high - 26}V${354 - up}A16 16 0 0 0 5 ${322 - up}V22Q5 5 22 5Z`;
}

/**
 * The card for Manager's Cut, 1104 wide: the manager's case in the spotlight of an empty stage. Its name stands at 447
 * to 553, its words from 574 to 906, and the two buttons, with `foot`, from 936 to 1084 (themes/game.css, .tax-card).
 */
export function taxArt(id: string, foot: boolean): string {
  const high = foot ? 1146 : 948;
  const orange = "#ff6a1a", blue = "#1fb6ff";
  const beam = (x: number, to: number, color: string) =>
    `<path d="M${x - 10} 40H${x + 10}L${to + 110} 372H${to - 110}Z" fill="url(#${id}${color === blue ? "u" : "o"})"/><path d="M${x - 20} 14H${x + 20}L${x + 26} 44H${x - 26}Z" fill="#39435a"/>`;
  const crowd = range(30).map((i) => {
    const n = ((i * 53 + 31) % 97) / 97;
    const x = 10 + i * 38, y = 412 + n * 14;
    return `<circle cx="${x}" cy="${y}" r="15"/><rect x="${x - 24}" y="${y + 12}" width="48" height="60" rx="18"/>${n > 0.6 ? `<path d="M${x + 19} ${y + 18}L${x + 25} ${y - 26}" stroke="#080a11" stroke-width="10" stroke-linecap="round"/>` : ""}`;
  });
  return `<defs>
<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f5fb"/><stop offset=".3" stop-color="#8e99ae"/><stop offset=".55" stop-color="#d5dcea"/><stop offset=".8" stop-color="#6b768d"/><stop offset="1" stop-color="#c3ccdc"/></linearGradient>
<linearGradient id="${id}n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d111c"/><stop offset="1" stop-color="#222b45"/></linearGradient>
${[["o", orange], ["u", blue]].map(([n, color]) => `<linearGradient id="${id}${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".8"/><stop offset="1" stop-color="${color}" stop-opacity=".08"/></linearGradient>`).join("")}
<radialGradient id="${id}l"><stop offset="0" stop-color="${orange}" stop-opacity=".8"/><stop offset="1" stop-color="${orange}" stop-opacity="0"/></radialGradient>
<clipPath id="${id}w"><rect x="12" y="12" width="1080" height="${high - 24}" rx="58"/></clipPath></defs>
<g clip-path="url(#${id}w)"><rect width="1104" height="${high}" fill="#1e2536"/><rect width="1104" height="450" fill="url(#${id}n)"/>
${beam(140, 470, blue)}${beam(330, 500, orange)}${beam(774, 604, orange)}${beam(964, 634, blue)}<path d="M0 26H1104" stroke="#5d6880" stroke-width="6"/>
<ellipse cx="552" cy="366" rx="430" ry="110" fill="url(#${id}l)"/>${icon("income", 422, 74, 260, "#fff7ea", "#1a2032")}
<path d="M190 340H914L986 384H118Z" fill="#2f3850" stroke="#0b0d14" stroke-width="5"/><path d="M118 386H986" stroke="${orange}" stroke-width="7"/><g fill="#080a11">${crowd.join("")}</g>
<path d="M0 436H1104V566H0Z" fill="${OTHER_COLORS.other}"/><path d="M0 436H1104V470H0Z" fill="#fff" opacity=".14"/><path d="M0 434H1104M0 568H1104" stroke="url(#${id}m)" stroke-width="10"/>
${foot ? `<path d="M0 912H1104V1146H0Z" fill="#121722"/><path d="M0 911H1104" stroke="url(#${id}m)" stroke-width="7"/>` : ""}</g>
<rect x="15" y="15" width="1074" height="${high - 30}" rx="60" fill="none" stroke="url(#${id}m)" stroke-width="20"/><rect x="4" y="4" width="1096" height="${high - 8}" rx="70" fill="none" stroke="#0b0d14" stroke-width="5"/><rect x="27" y="27" width="1050" height="${high - 54}" rx="48" fill="none" stroke="#0b0d14" stroke-width="4"/>${rivets([[56, 56], [1048, 56], [56, high - 56], [1048, high - 56]], 10)}`;
}
