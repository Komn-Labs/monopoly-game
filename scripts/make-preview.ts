/**
 * Draws the picture that a shared link shows (15.1): `npm run make:preview`.
 *
 * The game's name as on the home page's sign, over its street at night, drawn by headless Chrome. Run it when the
 * name or the words change (client/src/linkPreview/linkPreview.ts: a test fails until then), look at the picture,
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

const inline = (path: string, type: string): string => `data:${type};base64,${readFileSync(join(root, "client/src", path)).toString("base64")}`;
const text = (words: string): string => words.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

const PAGE = `<!DOCTYPE html><meta charset="utf-8"><style>
  @font-face { font-family: Heading; font-weight: 300 900; src: url("${inline("themes/city/fonts/red-hat-display-latin-wght-normal.woff2", "font/woff2")}"); }
  @font-face { font-family: Text; font-weight: 300 700; src: url("${inline("themes/city/fonts/red-hat-text-latin-wght-normal.woff2", "font/woff2")}"); }
  body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; position: relative; color: #f6ead8; background: linear-gradient(#0a0618, #2a0d24 46%, #0a0510 75%); text-align: center; }
  img, .shade { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 100%; }
  .shade { background: radial-gradient(ellipse 62% 52% at 50% 47%, rgb(8 3 14 / 0.82), rgb(8 3 14 / 0.5) 60%, transparent); }
  main { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  h1 { margin: 0; white-space: nowrap; font: 900 190px/1.1 Heading; letter-spacing: -0.025em; text-shadow: 0 0 22px rgb(255 60 50 / 0.8), 0 0 80px rgb(255 30 30 / 0.55), 0 6px 0 #5c0b14; }
  p { margin: 14px 0 0; font: 600 42px/1.2 Text; text-shadow: 0 2px 12px #000; }
  p + p { font-size: 29px; color: #ecc062; }
</style>
<img src="${inline("assets/lobby/night-street.webp", "image/webp")}"><img src="${inline("assets/lobby/night-lights.webp", "image/webp")}"><div class="shade"></div>
<main><h1>${text(PICTURE_WORDS.name)}</h1><p>${text(PICTURE_WORDS.line)}</p><p>${text(PICTURE_WORDS.facts)}</p></main>`;

/** In the page: waits for the letters and pictures, makes a long name smaller until it fits, and says how wide it is. */
const READY = `(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode()));
  const name = document.querySelector("h1");
  for (let size = 190; name.offsetWidth > ${width - 160} && size > 40; size -= 4) name.style.fontSize = size + "px";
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
  if (drawn.width > width - 160 || drawn.fonts.some((status) => status !== "loaded")) throw new Error(`The name doesn't fit, or its letters didn't come: ${JSON.stringify(drawn)}`);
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
