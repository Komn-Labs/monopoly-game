/**
 * Makes the waiting room's pictures of the theme (step 10.7): the real board lying in 3D with a stage built in its middle,
 * the wide picture on the theme card, and the round button. `npx tsx docs/last-encore/room.ts [address of the game]`;
 * the game must be running there (http://localhost:5173 when left out). Chrome draws it all: no other program is needed.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Devtools, findChrome, reachable, sleep, start, stopAll, waitFor } from "../../scripts/browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS } from "../../scripts/phoneScenarios.js";

const SITE = process.argv[2] ?? "http://localhost:5173";
const ART = new URL("../../client/src/themes/lastEncore/art/", import.meta.url);
const PORT = 9341;

const svg = (path: string) => `data:image/svg+xml;base64,${readFileSync(new URL(path, ART)).toString("base64")}`;
const piece = (name: string) => svg(`pieces/${name}.svg`);

/** Rivet with open wings, as in the middle of the board: cut out of the same drawing. */
const RAVEN = (() => {
  const centre = readFileSync(new URL("centre.svg", ART), "utf8");
  const defs = centre.match(/<defs>[\s\S]*?<\/defs>/)![0];
  const from = centre.indexOf('<g transform="translate(546 812)');
  return `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="270 670 552 290">${defs}${centre.slice(from, centre.lastIndexOf("</svg>"))}</svg>`).toString("base64")}`;
})();

/** Something standing upright on the board: `x` and `y` are where its foot is (the board is 1000 by 1000), `z` how high it starts. */
const standing = (x: number, y: number, width: number, height: number, look: string, z = 0) =>
  `<i class="up" style="left:${x - width / 2}px;top:${y - height}px;width:${width}px;height:${height}px;transform:translateZ(${z}px) rotateX(-90deg);${look}"></i>`;
/** A box standing on the board, seen from the front and from above. */
const box = (x: number, y: number, width: number, deep: number, high: number, front: string, top: string, z = 0) =>
  `<i class="flat" style="left:${x - width / 2}px;top:${y - deep}px;width:${width}px;height:${deep}px;transform:translateZ(${z + high}px);${top}"></i>${standing(x, y, width, high, front, z)}`;
const picture = (url: string) => `background:url('${url}') center bottom/contain no-repeat`;

/** The crowd: heads and raised arms, darker the further they are from the stage, and lit by it. The same people every time. */
function crowd(): string {
  const people: string[] = [];
  const luck = (n: number) => Math.abs((Math.sin(n * 91.7 + 11.3) * 43758.5) % 1);
  for (let row = 0; row < 9; row++) {
    for (let i = 0; i < 25; i++) {
      const [a, b, d] = [luck(row * 40 + i), luck(row * 57 + i * 3 + 900), luck(row * 23 + i * 7 + 400)];
      // Thinner towards the back and the sides, so it ends like a crowd and not like a block.
      if (d > 1.32 - row * 0.06 - (Math.abs(i - 12) / 12) * 0.25) continue;
      const x = 196 + i * 25.3 + (a - 0.5) * 16;
      const color = ["#4a587f", "#435075", "#3c4869", "#35405e", "#2e3852", "#283148", "#232b3f", "#1f2638", "#1b2131"][row]!;
      const left = a > 0.6 ? `<path d="M7 38L${2 + b * 4} 9" stroke="${color}" stroke-width="5" stroke-linecap="round"/>` : "";
      const right = b > 0.5 ? `<path d="M25 38L${27 + a * 4} 8" stroke="${color}" stroke-width="5" stroke-linecap="round"/>` : "";
      const phone = b > 0.5 && d < 0.12 ? `<rect x="${24 + a * 4}" y="1" width="6" height="9" rx="1.5" fill="#dff3ff"/>` : "";
      const person = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 66">${left}${right}${phone}<circle cx="16" cy="25" r="8" fill="${color}"/><path d="M4 66V45Q4 35 16 35T28 45V66Z" fill="${color}"/><path d="M9.5 20Q16 13 22.5 20" fill="none" stroke="${a > 0.5 ? "#ff8a3c" : "#4cc6ff"}" stroke-width="1.8" stroke-linecap="round" opacity="${(0.9 - row * 0.07).toFixed(2)}"/></svg>`;
      const high = 54 + b * 9;
      people.push(standing(x, 478 + row * 25 + (b - 0.5) * 14, high * 0.515, high, `background:url('data:image/svg+xml;base64,${Buffer.from(person).toString("base64")}') center/100% 100%`));
    }
  }
  return people.join("");
}

const TRUSS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 30" preserveAspectRatio="none"><path d="M0 3H600M0 27H600${Array.from({ length: 20 }, (_, i) => `M${i * 30} 27L${i * 30 + 15} 3L${i * 30 + 30} 27`).join("")}" fill="none" stroke="#aab5ca" stroke-width="4"/></svg>`;
const POST = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 260" preserveAspectRatio="none"><path d="M3 0V260M23 0V260${Array.from({ length: 9 }, (_, i) => `M3 ${i * 29}L23 ${i * 29 + 14}L3 ${i * 29 + 29}`).join("")}" fill="none" stroke="#97a2b8" stroke-width="4"/></svg>`;
const drawn = (code: string) => `background:url('data:image/svg+xml;base64,${Buffer.from(code).toString("base64")}') center/100% 100%`;
/** A beam of light from the truss, `to` where it falls. */
const beam = (from: number, to: number, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 330"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity=".04"/></linearGradient></defs><path d="M${from - 7} 0H${from + 7}L${to + 58} 330H${to - 58}Z" fill="url(#a)"/></svg>`;

const scene = (board: string): string => `<!doctype html><style>
html,body{margin:0;background:transparent;overflow:hidden}
.view{position:absolute;left:0;top:0;width:1315px;height:860px;perspective:2600px;perspective-origin:50% -4%}
.board{position:absolute;left:157px;top:-70px;width:1000px;height:1000px;transform-style:preserve-3d;transform:translateY(-31px) rotateX(51.5deg) scale(0.975);background:url('${board}') center/100% 100%;border-radius:8px}
i{position:absolute;display:block}.up{transform-origin:50% 100%}
.floor{left:164px;top:164px;width:672px;height:672px;background:radial-gradient(circle at 50% 34%,#ff6a1a66,transparent 52%),radial-gradient(circle at 18% 74%,#1fb6ff30,transparent 40%),radial-gradient(circle at 84% 78%,#1fb6ff30,transparent 40%),linear-gradient(#1a2033,#0b0e17);box-shadow:inset 0 0 0 3px #7e899e,inset 0 0 40px 10px #05070c}
.front{left:0;top:1000px;width:1000px;height:46px;transform-origin:0 0;transform:rotateX(-90deg);background:linear-gradient(#a3adc0,#525d74 12%,#232a3b 60%,#0f131d);border-radius:0 0 8px 8px}
.front::after{content:"";position:absolute;inset:14px 26px;border-top:3px solid #ff6a1a}
</style><div class="view"><div class="board"><i class="front"></i><i class="floor"></i>
${standing(500, 236, 600, 232, `background:linear-gradient(#0c0f19,#141a2a);box-shadow:inset 0 0 0 5px #6d7890`)}
${standing(500, 237, 560, 190, `background:radial-gradient(circle at 50% 60%,#ff6a1a59,transparent 62%),url('${svg("logo.svg")}') 50% 12%/58% auto no-repeat`, 30)}
${[["#ff8a3c", 70, 170], ["#4cc6ff", 170, 90], ["#4cc6ff", 450, 530], ["#ff8a3c", 550, 450]].map(([color, from, to]) => standing(500, 250, 620, 300, `${drawn(beam(from as number, to as number, color as string))}`)).join("")}
${box(500, 400, 560, 160, 34, "background:linear-gradient(#ff8a3c 0 5px,#2a3246 5px,#0e121c)", "background:linear-gradient(#222a3e,#3a4560);box-shadow:inset 0 0 0 3px #5b667e")}
${standing(206, 262, 24, 292, drawn(POST))}${standing(794, 262, 24, 292, drawn(POST))}
${standing(500, 262, 612, 30, drawn(TRUSS), 290)}
${[256, 356, 456, 544, 644, 744].map((x, i) => standing(x, 266, 26, 26, `border-radius:4px 4px 13px 13px;background:radial-gradient(circle at 50% 80%,#fff 0 22%,${i % 2 ? "#4cc6ff" : "#ff8a3c"} 45%,#1a2030 72%);box-shadow:0 0 22px 6px ${i % 2 ? "#4cc6ff99" : "#ff8a3c99"}`, 268)).join("")}
${[250, 750].map((x) => standing(x, 372, 96, 96, picture(piece("amplifier")), 34) + standing(x, 371, 84, 84, picture(piece("amplifier")), 122)).join("")}
${standing(500, 300, 300, 158, picture(RAVEN), 40)}
${standing(500, 352, 118, 118, picture(piece("drums")), 34)}
${standing(386, 380, 92, 92, picture(piece("guitar")), 34)}
${standing(616, 380, 78, 78, picture(piece("microphone")), 34)}
${box(500, 418, 180, 22, 14, "background:#1a2030", "background:#2c354b")}
${crowd()}
${standing(262, 815, 138, 138, picture(piece("bus")))}
${standing(760, 812, 74, 74, picture(piece("amplifier")))}${standing(700, 818, 58, 58, picture(piece("vinyl")))}
</div></div>`;

const profile = mkdtempSync(join(tmpdir(), "room-"));
start(findChrome(), ["--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "about:blank"], profile);
await waitFor("Chrome", reachable(`http://127.0.0.1:${PORT}/json/version`));
const tabs = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
const page = await Devtools.connect(tabs.find((tab) => tab.type === "page")!.webSocketDebuggerUrl, profile);
await page.send("Page.enable");
const size = (width: number, height: number, deviceScaleFactor: number) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: false });
const shot = async (format: "png" | "webp", clip: { x: number; y: number; width: number; height: number }, scale = 1): Promise<Buffer> => {
  const answer = (await page.send("Page.captureScreenshot", { format, quality: format === "webp" ? 86 : undefined, clip: { ...clip, scale } })) as { data: string };
  return Buffer.from(answer.data, "base64");
};

// The real board, with nobody on it and nothing in its middle.
const game = JSON.parse(SCENARIOS.trade()) as { state: { settings: { themeId: string }; properties: object } };
game.state.settings.themeId = "lastEncore";
game.state.properties = {};
await size(1440, 1000, 2);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("boardGame.counted", "no"); localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(JSON.stringify(game))});` });
await page.send("Page.navigate", { url: `${SITE}/local?seed=scenario` });
await waitFor("the board", () => page.evaluate<boolean>(`!!document.querySelector(".board .tile")`), 40_000);
await sleep(1500);
const clip = await page.evaluate<{ x: number; y: number; width: number; height: number }>(`(() => {
  document.head.insertAdjacentHTML("beforeend", "<style>.pieces, .board__center > *, .dialog-backdrop { visibility: hidden !important } * { animation: none !important }</style>");
  const { x, y, width, height } = document.querySelector(".board").getBoundingClientRect();
  return { x, y, width, height };
})()`);
const board = `data:image/png;base64,${(await shot("png", clip)).toString("base64")}`;

await size(1315, 860, 1);
await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
const { frameTree } = (await page.send("Page.getFrameTree")) as { frameTree: { frame: { id: string } } };
await page.send("Page.navigate", { url: "about:blank" });
await sleep(300);
await page.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: scene(board) });
await sleep(1500);
const save = (name: string, picture: Buffer) => writeFileSync(new URL(`room/${name}.webp`, ART), picture);
save("board", await shot("webp", { x: 0, y: 0, width: 1315, height: 860 }));
// On the card and the button there is a page behind it.
await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 11, g: 13, b: 20, a: 1 } });
save("picture", await shot("webp", { x: 277, y: 8, width: 760, height: 380 }, 560 / 760));
save("button", await shot("webp", { x: 575, y: 112, width: 164, height: 164 }, 128 / 164));
console.log("The board, the picture and the button are in client/src/themes/lastEncore/art/room/");
stopAll();
process.exit(0);
