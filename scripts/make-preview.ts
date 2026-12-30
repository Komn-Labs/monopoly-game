/**
 * Draws the picture that a shared link shows (15.1): `npm run make:preview`.
 *
 * The home page's two heroes on the board, with its logo between them, drawn by headless Chrome. With another name than
 * the logo's (HOME_LOGO, client/src/screens/lobbyArt.ts) it writes the name itself, as the home page does. Run it when the
 * name, the logo or the words change (client/src/linkPreview/linkPreview.ts: a test fails until then), look at the picture,
 * and commit it. The words are kept inside the file too, for that test.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readJpeg, withComment } from "../client/src/linkPreview/jpeg.js";
import { PICTURE, PICTURE_SIZE, PICTURE_WORDS } from "../client/src/linkPreview/linkPreview.js";
import { Devtools, findChrome, reachable, start, stopAll, waitFor } from "./browserTools.js";

const root = resolve(import.meta.dirname, "..");
const PORT = 9351;
const { width, height } = PICTURE_SIZE;
/** How wide the name can be: between the heroes. */
const NAME_ROOM = 660;

const inline = (path: string, type: string): string => `data:${type};base64,${readFileSync(join(root, "client/src", path)).toString("base64")}`;
const text = (words: string): string => words.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

const art = (name: string): string => inline(`assets/home/${name}.avif`, "image/avif");
const logoSays = /HOME_LOGO = \{ says: "([^"]+)"/.exec(readFileSync(join(root, "client/src/screens/lobbyArt.ts"), "utf8"))?.[1];
if (!logoSays) throw new Error("lobbyArt.ts no longer says which name the logo has (HOME_LOGO)");
const name = PICTURE_WORDS.name === logoSays ? `<img class="logo" src="${art("logo")}">` : `<h1>${text(PICTURE_WORDS.name)}</h1>`;

// The scene as in home.css, whose --s is a hundredth of the height, with the heroes further apart: the name is larger here.
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><style>
  @font-face { font-family: Heading; font-weight: 600; src: url("${inline("themes/city/fonts/source-serif-4-latin-600-normal.woff2", "font/woff2")}"); }
  @font-face { font-family: Text; font-weight: 400 700; src: url("${inline("themes/city/fonts/cabin-latin-wght-normal.woff2", "font/woff2")}"); }
  body { --s: ${height / 100}px; margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; position: relative; color: #fbf1da; background: #050a22; text-align: center; }
  body > * { position: absolute; }
  .sky { inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
  .board { bottom: calc(-2.5 * var(--s)); left: calc(50% - 96.3 * var(--s)); width: calc(192.6 * var(--s)); }
  .shade { bottom: calc(15 * var(--s)); width: calc(46 * var(--s)); height: calc(7 * var(--s)); background: radial-gradient(closest-side, rgb(2 4 16 / 0.92), rgb(2 4 16 / 0.6) 45%, transparent); }
  .keymask { height: calc(78 * var(--s)); bottom: calc(17 * var(--s)); right: calc(50% + 39 * var(--s)); }
  .regent { height: calc(76 * var(--s)); bottom: calc(17 * var(--s)); left: calc(50% + 39 * var(--s)); }
  .dusk { inset: 0; background: radial-gradient(ellipse 46% 62% at 50% 52%, rgb(5 11 38 / 0.8), rgb(5 11 38 / 0.45) 60%, transparent), linear-gradient(transparent 70%, rgb(3 6 22 / 0.8)); }
  main { inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .logo { height: 236px; }
  h1 { margin: 0; white-space: nowrap; font: 600 170px/1.2 Heading; color: #e6b24a; text-shadow: 0 4px 24px #050a22; }
  p { margin: 18px 0 0; font: 700 41px/1.2 Text; text-shadow: 0 2px 12px #050a22, 0 0 3px #050a22; }
  p + p { margin-top: 12px; font-size: 28px; color: #ffe9a8; }
</style>
<img class="sky" src="${art("sky")}"><img class="board" src="${art("board")}">
<i class="shade" style="left: 4%"></i><i class="shade" style="right: 4%"></i>
<img class="keymask" src="${art("keymask")}"><img class="regent" src="${art("regent")}"><div class="dusk"></div>
<main>${name}<p>${text(PICTURE_WORDS.line)}</p><p>${text(PICTURE_WORDS.facts)}</p></main>`;

/** In the page: waits for the letters and pictures, makes a long name smaller until it fits, and says how wide it is. */
const READY = `(async () => {
  await Promise.all([...document.fonts].map((font) => font.load()));
  await Promise.all([...document.images].map((image) => image.decode()));
  const name = document.querySelector("h1, .logo");
  for (let size = 170; name.matches("h1") && name.offsetWidth > ${NAME_ROOM} && size > 40; size -= 4) name.style.fontSize = size + "px";
  return { width: name.offsetWidth, fonts: [...document.fonts].map((font) => font.status) };
})()`;

const scratch = mkdtempSync(join(tmpdir(), "make-preview-"));
try {
  const page = join(scratch, "picture.html");
  writeFileSync(page, PAGE);
  start(findChrome(), ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(scratch, "profile")}`, `file://${page}`], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${PORT}/json/version`));
  const tabs = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as Array<{ url: string; webSocketDebuggerUrl: string }>;
  const chrome = await Devtools.connect(tabs.find(({ url }) => url.startsWith("file:"))!.webSocketDebuggerUrl, scratch);
  await chrome.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor("the page", () => chrome.evaluate<boolean>(`document.readyState === "complete"`));
  const drawn = await chrome.evaluate<{ width: number; fonts: string[] }>(READY);
  if (drawn.width > NAME_ROOM || drawn.fonts.some((status) => status !== "loaded")) throw new Error(`The name doesn't fit, or its letters didn't come: ${JSON.stringify(drawn)}`);
  const { data } = (await chrome.send("Page.captureScreenshot", { format: "jpeg", quality: 84 })) as { data: string };
  const picture = withComment(Buffer.from(data, "base64"), JSON.stringify(PICTURE_WORDS));
  writeFileSync(PICTURE, picture);
  const size = readJpeg(picture);
  console.log(`${fileURLToPath(PICTURE)}: "${PICTURE_WORDS.name}", ${size.width} × ${size.height}, ${Math.round(picture.length / 1000)} KB. Look at it before you commit it.`);
  chrome.close();
} finally {
  stopAll();
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
