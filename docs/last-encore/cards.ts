/**
 * The cards of the Last Encore theme, everything on them but their words: 436
 * wide and 704 high, as the game's cards are. A place's card is a stage pass in a
 * metal frame, Backstage Pass is a torn concert ticket, Merch Crate a flight case.
 * The name stands at 319 to 355, the words from 364 to 678.
 */
import { ICONS } from "./icons.js";

export type CardKind = "place" | "ticket" | "case";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** One icon as a picture inside a picture. */
export const icon = (name: string, x: number, y: number, size: number, color: string, hole: string) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="color:${color};--hole:${hole}">${ICONS[name]}</svg>`;

/** A show at night, lit in the card's colour, with the tile's landmark over the stage. `seed` moves the crowd and the lamps. */
function show(id: string, name: string, glow: string, seed: number): string {
  const n = (i: number) => ((seed * 37 + i * 53) % 97) / 97;
  const beams = [60, 140, 284, 364].map((x, i) => {
    const to = 212 + (i - 1.5) * 26 + (n(i) - 0.5) * 70;
    return `<path d="M${x - 5} 18H${x + 5}L${to + 46} 236H${to - 46}Z" fill="url(#${id}b)"/><path d="M${x - 9} 6H${x + 9}L${x + 12} 20H${x - 12}Z" fill="#39435a"/>`;
  });
  const crowd = range(17).map((i) => {
    const x = 6 + i * 26 + (n(i + 7) - 0.5) * 10, y = 262 + n(i + 19) * 10;
    const hand = n(i + 31) > 0.55 ? `<path d="M${x + 13} ${y + 12}L${x + 17} ${y - 17}" stroke="#080a11" stroke-width="7" stroke-linecap="round"/>` : "";
    return `<circle cx="${x}" cy="${y}" r="10"/><rect x="${x - 16}" y="${y + 8}" width="32" height="40" rx="12"/>${hand}`;
  });
  return `<g clip-path="url(#${id}w)"><rect width="436" height="330" fill="url(#${id}n)"/>${beams.join("")}
<ellipse cx="218" cy="232" rx="190" ry="74" fill="url(#${id}l)"/><path d="M0 12H436" stroke="#5d6880" stroke-width="3"/>
${icon(name, 142, 52, 152, "#fff7ea", "#1a2032")}
<path d="M58 214H378L408 240H28Z" fill="#2f3850" stroke="#0b0d14" stroke-width="3"/><path d="M28 241H408" stroke="${glow}" stroke-width="4"/><g fill="#080a11">${crowd.join("")}</g></g>`;
}

const rivets = (at: [number, number][], r = 5) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#eef2fa" stroke="#3a4256" stroke-width="1.6"/>`).join("");

/** `id` makes this picture's gradients its own when many are on one page. `color`: the set's. */
export function cardArt({ id, kind, name, color, seed }: { id: string; kind: CardKind; name: string; color: string; seed: number }): string {
  const defs = `<defs>
<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f5fb"/><stop offset=".3" stop-color="#8e99ae"/><stop offset=".55" stop-color="#d5dcea"/><stop offset=".8" stop-color="#6b768d"/><stop offset="1" stop-color="#c3ccdc"/></linearGradient>
<linearGradient id="${id}n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d111c"/><stop offset="1" stop-color="#222b45"/></linearGradient>
<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity=".1"/></linearGradient>
<radialGradient id="${id}l"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf3e2"/><stop offset="1" stop-color="#e9d9b8"/></linearGradient>
<clipPath id="${id}w">${kind === "ticket" ? `<path d="${TICKET}"/>` : `<rect x="8" y="8" width="420" height="312" rx="20"/>`}</clipPath></defs>`;
  const badge = (ring: string, back: string, ink: string) =>
    `<circle cx="218" cy="274" r="42" fill="#0b0d14"/><circle cx="218" cy="274" r="38" fill="${back}" stroke="${ring}" stroke-width="5"/>${icon(name, 193, 249, 50, ink, back)}`;
  const picture = show(id, name, color, seed);
  if (kind === "ticket") {
    const bars = range(34).map((i) => `<path d="M${74 + i * 8.6} 690V${676}" stroke="#2a2118" stroke-width="${[2, 4, 1.6, 3][(i * 7) % 4]}"/>`).join("");
    return `${defs}<path d="${TICKET}" fill="url(#${id}p)"/>${picture}<path d="M8 312H428V362H8Z" fill="${color}"/><path d="M8 312H428M8 362H428" stroke="#2a2118" stroke-width="2" opacity=".5"/>
<path d="M26 646H410" stroke="#a08c66" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/><g opacity=".85" transform="translate(0 -14)">${bars}</g><path d="${TICKET}" fill="none" stroke="#fff6e0" stroke-width="3"/>${badge("#fbf3e2", color, "#fff")}`;
  }
  if (kind === "case") {
    const corner = `<path d="M3 26Q3 3 26 3H84L72 34H44Q34 34 34 44V72L3 84Z" fill="url(#${id}m)" stroke="#0b0d14" stroke-width="2.5"/>${rivets([[22, 22], [60, 19], [19, 60]], 6)}`;
    const corners = ["", "translate(436 0) scale(-1 1)", "translate(0 704) scale(1 -1)", "translate(436 704) scale(-1 -1)"].map((t) => `<g transform="${t}">${corner}</g>`).join("");
    const latch = (x: number) => `<g transform="translate(${x} 337)"><rect x="-22" y="-32" width="44" height="64" rx="7" fill="url(#${id}m)" stroke="#0b0d14" stroke-width="2.5"/><path d="M-10 0Q-10-15 0-15 10-15 10 0 10 15 0 15-10 15-10 0Z" fill="#2a3246" stroke="#0b0d14" stroke-width="2"/><path d="M0-12V12" stroke="#dfe5f1" stroke-width="5"/></g>`;
    return `${defs}<rect x="3" y="3" width="430" height="698" rx="26" fill="#1a2030"/><path d="M34 380H402V670H34Z" fill="#232b3f"/>
${range(8).map((i) => `<path d="M34 ${396 + i * 38}H402" stroke="#1b2233" stroke-width="3"/>`).join("")}
${picture}<path d="M8 312H428V362H8Z" fill="${color}"/><path d="M8 311H428M8 363H428" stroke="url(#${id}m)" stroke-width="7"/>
<rect x="8" y="8" width="420" height="688" rx="22" fill="none" stroke="url(#${id}m)" stroke-width="11"/><rect x="2.5" y="2.5" width="431" height="699" rx="27" fill="none" stroke="#0b0d14" stroke-width="2.5"/>${corners}${latch(30)}${latch(406)}${badge("#d5dcea", "#1e2434", "#fff")}`;
  }
  return `${defs}<rect x="3" y="3" width="430" height="698" rx="26" fill="#161c2b"/><path d="M12 366H424V676Q424 692 408 692H28Q12 692 12 676Z" fill="#1e2536"/>
${picture}<path d="M8 312H428V362H8Z" fill="${color}"/><path d="M8 312H428V326H8Z" fill="#fff" opacity=".16"/><path d="M8 311H428M8 363H428" stroke="url(#${id}m)" stroke-width="5"/>
<rect x="7" y="7" width="422" height="690" rx="23" fill="none" stroke="url(#${id}m)" stroke-width="9"/><rect x="2.5" y="2.5" width="431" height="699" rx="27" fill="none" stroke="#0b0d14" stroke-width="2.5"/><rect x="13" y="13" width="410" height="678" rx="17" fill="none" stroke="#0b0d14" stroke-width="2"/>${rivets([[24, 24], [412, 24], [24, 680], [412, 680]])}${badge("#d5dcea", "#1e2434", "#fff")}`;
}

/** A ticket: a bite out of each side where it folds, and a torn edge at the foot. */
const TICKET = `M22 5H414Q431 5 431 22V322A16 16 0 0 0 431 354V676L418 698 402 684 388 700 371 686 356 698 340 684 322 700 305 687 289 698 272 684 254 700 238 686 221 698 204 685 188 700 171 686 154 698 137 684 120 700 103 687 87 698 70 684 53 700 36 686 20 698 5 678V354A16 16 0 0 0 5 322V22Q5 5 22 5Z`;
