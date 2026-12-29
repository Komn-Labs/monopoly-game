/**
 * Makes the design sheet (step 10.1): `npx tsx docs/last-encore/sheet.ts` writes
 * sheet.html beside it, one page with every drawing in it that opens in any browser.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { cardArt, type CardKind } from "../../client/src/themes/lastEncore/cards.js";
import { ICONS } from "../../client/src/themes/lastEncore/icons.js";
import { BOARD, CARDS, CARD_DECKS, HOTEL, PLAYER_COLORS, type ColorGroup, type Tile } from "../../shared/src/index.js";
import { SET_COLORS as SETS } from "../../client/src/themes/lastEncore/colors.js";
import { BACKSTAGE, MERCH, TILES } from "./words.js";

const here = (path: string) => new URL(path, import.meta.url);
const file = (path: string) => `data:image/svg+xml;base64,${Buffer.from(readFileSync(here(path))).toString("base64")}`;

const LEGS: Record<ColorGroup, string> = { brown: "Garage Years", lightBlue: "Club Circuit", pink: "College Halls", orange: "Summer Festivals", red: "Theatre Run", yellow: "Coast Arenas", green: "World Stadiums", darkBlue: "Grand Finale" };
/** Which piece each player colour has, in PLAYER_COLORS' order. */
const PIECES = [["guitar", "Guitar"], ["drums", "Drum kit"], ["bus", "Tour bus"], ["amplifier", "Amplifier"], ["headphones", "Headphones"], ["microphone", "Microphone"], ["vinyl", "Vinyl record"], ["rivet", "Rivet"]] as const;

const iconName = (tile: Tile): string =>
  tile.type === "tax" ? (tile.percent ? "income" : "luxury") : ICONS[tile.index] ? String(tile.index) : tile.type;
const svg = (name: string, cls = "icon") => `<svg class="${cls}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

/** Something of everything on the board, to see that it stands out: [owner, buildings, mortgaged]. */
const OWNED: Record<number, [number, number, boolean?]> = { 1: [0, 5], 3: [0, 5], 6: [1, 4], 8: [1, 4], 9: [1, 3], 11: [2, 2], 13: [2, 2], 14: [2, 1], 16: [3, 1], 18: [3, 1], 19: [3, 0], 21: [4, 0], 23: [4, 0], 5: [5, 0, true], 15: [5, 0], 12: [6, 0], 31: [7, 0], 32: [7, 0, true], 39: [0, 0] };
const STANDING: [number, number][] = [[39, 0], [24, 1], [35, 2], [0, 3], [20, 4], [27, 5], [12, 6], [7, 7]];

function place(i: number): { row: number; col: number; side: string } {
  if (i <= 10) return { row: 11, col: 11 - i, side: "bottom" };
  if (i <= 20) return { row: 21 - i, col: 1, side: "left" };
  if (i <= 30) return { row: 1, col: i - 19, side: "top" };
  return { row: i - 29, col: 11, side: "right" };
}
const caption = (t: Tile) =>
  "price" in t ? `$${t.price}` : t.type === "tax" ? (t.percent ? `$${t.amount} or ${t.percent}%` : `Pay $${t.amount}`) : t.type === "start" ? "Pass $200 · Land $300" : t.type === "goToJail" ? "To the Security Room" : t.type === "jail" ? "Just visiting" : "";

const tiles = BOARD.map((t) => {
  const { row, col, side } = place(t.index);
  const [owner, built, mortgaged] = OWNED[t.index] ?? [];
  const strip = t.type === "property" ? `<span class="strip" style="background:${SETS[t.group]}">${built === HOTEL ? svg("hotel", "hotel") : svg("house", "house").repeat(built ?? 0)}</span>` : "";
  const here = STANDING.filter(([at]) => at === t.index).map(([, p]) => `<img class="figure" src="${file(`../../client/src/themes/lastEncore/art/pieces/${PIECES[p]![0]}.svg`)}" alt="" style="--p:${PLAYER_COLORS[p]!.value}">`).join("");
  return `<div class="tile ${side} ${t.index % 10 ? "" : "corner"} ${t.type} ${mortgaged ? "mortgaged" : ""}" style="grid-area:${row}/${col}">${strip}<span class="body">${svg(iconName(t))}<b>${TILES[t.index]}</b><small>${mortgaged ? "MORTGAGED" : caption(t)}</small></span>${owner === undefined ? "" : `<i class="owner" style="background:${PLAYER_COLORS[owner]!.value}"></i>`}${here}</div>`;
}).join("");

const pips: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const face = (n: number, cls: string) => `<span class="${cls}">${Array.from({ length: 9 }, (_, i) => `<i class="${pips[n]!.includes(i) ? "pip" : ""}"></i>`).join("")}</span>`;
const cube = (turn: string, [f, r, t]: [number, number, number]) => `<span class="cube" style="transform:${turn}">${face(f, "face front")}${face(r, "face right")}${face(t, "face up")}</span>`;

const card = (id: string, kind: CardKind, name: string, title: string, color: string, seed: number, body: string) =>
  `<article class="card ${kind}"><svg viewBox="0 0 436 704" aria-hidden="true">${cardArt({ id, kind, name, color, seed })}</svg><h3 class="${title.length > 15 ? "long" : ""}">${title}</h3><div class="words">${body}</div></article>`;
const rows = (list: [string, string][]) => `<dl>${list.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
const placeCard = (index: number) => {
  const t = BOARD[index]!;
  if (t.type !== "property") throw new Error("not a place");
  const [none, one, two, three, four, stage] = t.rent;
  return card(`p${index}`, "place", String(index), TILES[index]!, SETS[t.group], index, rows([["Price", `$${t.price}`], ["No amp stacks", `$${none}`], ["Whole set", `$${none * 2}`], ["1 amp stack", `$${one}`], ["2 amp stacks", `$${two}`], ["3 amp stacks", `$${three}`], ["4 amp stacks", `$${four.toLocaleString("en")}`], ["Main stage", `$${stage.toLocaleString("en")}`], ["Each amp stack or main stage", `$${t.houseCost}`], ["Mortgage value", `$${t.price / 2}`]]));
};
const deckList = (name: string, says: readonly string[]) => `<div><h3>${name}</h3><ol>${says.map((s) => `<li>${s}</li>`).join("")}</ol></div>`;
if (BACKSTAGE.length !== CARDS.chance.length || MERCH.length !== CARDS.chest.length || TILES.length !== BOARD.length || CARD_DECKS.length !== 2) throw new Error("A name or a card is missing");

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Last Encore design sheet</title><meta name="claude:search" content="The design sheet of Last Encore, a rock world tour theme for a property-trading board game: the whole dark board, three cards, the dice, eight playing pieces, the icons, colours and card texts on one page to look at and agree on."><style>
@font-face{font-family:Cabin;src:url(data:font/woff2;base64,${readFileSync(here("../../client/src/themes/city/fonts/cabin-latin-wght-normal.woff2")).toString("base64")}) format("woff2");font-weight:400 700}
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0b0d14;color:#f4f1ea;font:16px/1.5 Cabin,system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:32px 20px 80px}header img{width:min(420px,80%)}h1{font-size:28px;margin:8px 0 4px}h2{margin:56px 0 6px;font-size:22px}h2+p{margin:0 0 20px}p{color:#b9c0ce;max-width:70ch}h3{margin:0 0 6px;font-size:17px}
.frame{border-style:solid;border-width:clamp(12px,2.2vw,24px);border-image:url("${file("../../client/src/themes/lastEncore/art/board-frame.svg")}") 34 fill stretch;width:min(100%,1040px);margin:auto}
.grid{container-type:inline-size;aspect-ratio:1;display:grid;grid-template:1.6fr repeat(9,minmax(0,1fr)) 1.6fr/1.6fr repeat(9,minmax(0,1fr)) 1.6fr;gap:3px;background:#0b0d14;font-size:.99cqw}
.centre{grid-area:2/2/11/11;background:url("${file("../../client/src/themes/lastEncore/art/logo.svg")}") 50% 8.5%/26.8% auto no-repeat,url("${file("../../client/src/themes/lastEncore/art/centre.svg")}") center/cover;border:1px solid #3a4359;display:grid;place-items:center;align-content:center;gap:1.6em;padding-bottom:9%}.centre strong{font-size:3.6em;line-height:1}
.button{font:600 1.9em Cabin,sans-serif;color:#160a02;background:linear-gradient(#ff9a4d,#ff6a1a);border:1px solid #ffc79c;border-radius:.6em;padding:.45em 1.5em;box-shadow:0 .2em 0 #a63b00,0 0 1.2em rgb(255 106 26/.45)}
.tile{position:relative;background:linear-gradient(#232a3d,#1b2130);border-radius:3px;box-shadow:inset 0 0 0 1px #353e54;display:flex;min-width:0;min-height:0;text-align:center;line-height:1.12}
.bottom{flex-direction:column}.top{flex-direction:column-reverse}.left{flex-direction:row-reverse}.strip{flex:none;display:flex;gap:.12em;align-items:center;justify-content:center;border-radius:2px;box-shadow:inset 0 1px 0 rgb(255 255 255/.35)}
:is(.top,.bottom) .strip{height:22%}:is(.left,.right) .strip{width:24%;flex-direction:column}
.house,.hotel{width:1.42em;height:1.42em;color:#0b0d14;--hole:#fff}.hotel{width:2em;height:2em}
.body{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.25em;padding:.2em}.icon{flex:none;width:2.7em;height:2.7em;color:#dfe5f1;--hole:#1e2434}.tile b{font-weight:600;font-size:1.04em}.tile small{font-size:1em;color:#b9c0ce}
.corner .icon{width:4.8em;height:4.8em;color:#ff8a3c}.corner small{font-size:.92em;white-space:nowrap}.corner b{font-size:1.5em;text-transform:uppercase}.goToJail .icon,.goToJail b{color:#ff5a52}.jail .icon{color:#1fb6ff}.chance .icon{color:#1fb6ff}.chest .icon{color:#ff8a3c}
.owner{position:absolute;box-shadow:0 0 0 1px rgb(244 241 234/.6)}.bottom .owner{inset:auto 0 0;height:.7em}.top .owner{inset:0 0 auto;height:.7em}.left .owner{inset:0 auto 0 0;width:.7em}.right .owner{inset:0 0 0 auto;width:.7em}
.mortgaged .body{opacity:.55}.mortgaged .strip{filter:grayscale(1) brightness(.6)}.mortgaged small{color:#ff8a80!important;font-size:.85em!important;font-weight:700}
.figure{position:absolute;right:-.5em;bottom:.6em;width:4.2em;height:4.2em;filter:drop-shadow(0 0 1px #f4f1ea) drop-shadow(0 0 .35em var(--p))}
.dice{display:flex;gap:2.4em;align-items:center}.die{display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);width:5.6em;height:5.6em;padding:.8em;border-radius:1.05em;background:linear-gradient(145deg,#3d465c,#171b27 60%);box-shadow:inset 0 0 0 .1em #707b92,inset 0 .16em 0 .06em rgb(255 255 255/.25),0 .4em .7em rgb(0 0 0/.6)}
.pip{place-self:center;width:1.12em;height:1.12em;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffd9a8,#ff6a1a 55%);box-shadow:0 0 .5em .06em rgb(255 106 26/.8)}
.bigdice{display:flex;flex-wrap:wrap;gap:56px 72px;align-items:center;font-size:16px;padding:10px 20px 20px}.cube{position:relative;width:5.6em;height:5.6em;transform-style:preserve-3d;margin:1em}.face{position:absolute;inset:0;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:.8em;border-radius:.7em;background:linear-gradient(145deg,#3d465c,#171b27 70%);box-shadow:inset 0 0 0 .1em #707b92}.front{transform:translateZ(2.8em)}.right.face{transform:rotateY(90deg) translateZ(2.8em)}.up{transform:rotateX(90deg) translateZ(2.8em);filter:brightness(1.35)}.face.right{filter:brightness(.72)}
.row{display:flex;flex-wrap:wrap;gap:28px}.card{position:relative;width:327px;font-size:16.5px;line-height:1.1;filter:drop-shadow(0 10px 16px rgb(0 0 0/.6))}.card svg{display:block;width:100%;height:auto}.card h3{position:absolute;inset:239.5px 14px auto;height:27px;display:grid;place-items:center;margin:0;font-size:22px;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;text-shadow:0 1px 3px rgb(0 0 0/.75)}.card h3.long{font-size:19px;letter-spacing:.02em}
.words{position:absolute;inset:275px 24px 20px}.words dl{margin:0;height:100%;display:flex;flex-direction:column}.words dl div{flex:1;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #39435a}.words dl div:last-child{border:0}.words dd{margin:0;font-weight:600}.words dl div:nth-child(4){background:#ff6a1a;color:#160a02;border-radius:5px;margin:0 -7px;padding:0 7px}.words p{margin:0;height:88%;display:grid;place-items:center;text-align:center;font-size:19px;line-height:1.3;color:inherit}.ticket .words{color:#241a10}
.pieces{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:20px}.pieces figure{margin:0;text-align:center}.coin{display:grid;place-items:center;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 35% 28%,#3a445c,#12161f 75%);border:7px solid var(--p);box-shadow:0 0 0 1.5px #9aa3b2,inset 0 0 0 3px #0b0d14,inset 0 0 0 5px #9aa3b2,0 6px 12px rgb(0 0 0/.5)}.coin img{width:74%}.small{display:flex;gap:10px;justify-content:center;align-items:end;margin-top:8px}.small img:first-child{width:40px}.small img:last-child{width:24px}
.icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:16px;text-align:center;font-size:13px;line-height:1.2}.icons .icon{width:48px;height:48px}.swatches{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;font-size:14px}.swatches i{display:block;height:56px;border-radius:8px;box-shadow:inset 0 0 0 1px rgb(255 255 255/.15)}
.lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:32px}ol{margin:0;padding-left:26px;color:#dfe2ea}li{margin:3px 0}
</style></head><body><main>
<header><img src="${file("../../client/src/themes/lastEncore/art/logo.svg")}" alt="Last Encore"><h1>Design sheet</h1><p>A world tour with the band Neon Talons and Rivet, their chrome raven. The rules, the prices and the order of the tiles are the same as on every board: only the look and the words change.</p></header>
<h2>The board</h2><p>With amp stacks (houses), main stages (hotels), owners, mortgages and all eight pieces on it, to see that everything stands out on the dark tiles.</p>
<div class="frame"><div class="grid">${tiles}<div class="centre"><strong>Ann’s turn</strong><div class="dice">${face(4, "die")}${face(3, "die")}</div><span class="button">Roll dice</span></div></div></div>
<h2>The cards</h2><p>A place’s card is a stage pass in a metal frame. Backstage Pass is a torn concert ticket, and Merch Crate is a flight case.</p>
<div class="row">${placeCard(29)}${card("t", "ticket", "chance", "Backstage Pass", "#1287cc", 7, `<p>${BACKSTAGE[5]}</p>`)}${card("c", "case", "chest", "Merch Crate", "#d9560f", 2, `<p>${MERCH[1]}</p>`)}</div>
<h2>The dice</h2><p>Black metal with glowing orange pips: flat when they lie still, cubes while they roll.</p>
<div class="bigdice">${[1, 2, 3, 4, 5, 6].map((n) => face(n, "die")).join("")}${cube("rotateX(-28deg) rotateY(-32deg)", [5, 3, 6])}${cube("rotateX(-40deg) rotateY(-52deg) rotateZ(14deg)", [2, 6, 4])}</div>
<h2>The pieces</h2><p>Each belongs to a player’s colour and keeps a rim in it, so both the shape and the colour tell players apart. Below each: its size on the board, and smaller.</p>
<div class="pieces">${PIECES.map(([id, name], i) => `<figure><span class="coin" style="--p:${PLAYER_COLORS[i]!.value}"><img src="${file(`../../client/src/themes/lastEncore/art/pieces/${id}.svg`)}" alt=""></span><span class="small"><img src="${file(`../../client/src/themes/lastEncore/art/pieces/${id}.svg`)}" alt=""><img src="${file(`../../client/src/themes/lastEncore/art/pieces/${id}.svg`)}" alt=""></span><figcaption>${name}</figcaption></figure>`).join("")}</div>
<h2>The icons</h2><p>One for every tile, in one colour, clear at 24 pixels.</p>
<div class="icons">${BOARD.filter((t, i) => BOARD.findIndex((u) => iconName(u) === iconName(t)) === i).map((t) => `<span>${svg(iconName(t))}<br>${TILES[t.index]}</span>`).join("")}<span>${svg("house")}<br>Amp stack</span><span>${svg("hotel")}<br>Main stage</span></div>
<h2>The colours</h2><p>The eight legs of the tour, then the page.</p>
<div class="swatches">${(Object.keys(SETS) as ColorGroup[]).map((g) => `<span><i style="background:${SETS[g]}"></i>${LEGS[g]}<br>${SETS[g]}</span>`).join("")}${[["Page", "#0b0d14"], ["Board", "#141826"], ["Tiles", "#1e2434"], ["Text", "#f4f1ea"], ["Main accent", "#ff6a1a"], ["Second accent", "#1fb6ff"], ["Metal edges", "#9aa3b2"]].map(([n, v]) => `<span><i style="background:${v}"></i>${n}<br>${v}</span>`).join("")}</div>
<h2>The card texts</h2><p>Each card does what the card in the same place does on every board.</p><div class="lists">${deckList("Backstage Pass", BACKSTAGE)}${deckList("Merch Crate", MERCH)}</div>
</main></body></html>`;
writeFileSync(here("sheet.html"), page);
console.log(`sheet.html: ${Math.round(page.length / 1024)} KB`);
