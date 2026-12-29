/**
 * How much a phone downloads: `npm run check:size` (13.7). It builds the page, opens it in headless Chrome on a phone that
 * has never seen it, and counts every byte that comes over the line, sent compressed as Cloudflare sends it:
 *
 *   - the home page: all it needs itself, and with what it then fetches behind it for the game;
 *   - all that comes when the game is kept for playing without internet too (the service worker, 13.8);
 *   - a game on one screen, until the dice can be tapped, and with the walking pieces' pictures.
 * The phone is upright (390 × 844): one held sideways, a tablet and a computer get larger pictures.
 *
 * It fails when one of them is over its budget (BUDGETS), and lists the largest files. Bytes are the same on every
 * computer, so `check:pr` and CI run this. Time is not: `npm run check:size -- --time` also measures, on a slow phone (slow
 * 4G, a processor four times slower), how long each takes and how smoothly the dice roll. It never fails on those: they are
 * for docs/MOBILE.md, section 13.7, measured with nothing else running.
 */
import { createServer, request, type IncomingMessage } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { parseArgs } from "node:util";
import { brotliCompressSync, constants } from "node:zlib";
import { Devtools, buildGame, findChrome, reachable, sleep, start, startGame, stopAll, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS } from "./phoneScenarios.js";

/** In KB (1000 bytes), a little over what each is now. Raise one only for something worth the wait it costs a player. */
const BUDGETS = {
  "Home page": 480,
  "Home page, with what comes behind it": 1100,
  "Home page, and what is kept for no internet": 1180,
  "A game, until the dice": 1250,
  "A game, with its walking pieces": 4100,
  "A game, and every piece kept for no internet": 4550,
} as const;
type Measured = keyof typeof BUDGETS;

const { values: options } = parseArgs({ options: { time: { type: "boolean", default: false }, rounds: { type: "string", default: "3" }, list: { type: "boolean", default: false } } });
const PORT = 5179;
const GAME_PORT = 5180;
const DEBUG_PORT = 9337;
const root = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "size-check-"));

/** Chrome's own "Slow 4G", and a phone in the middle of the range. */
const SLOW_4G = { offline: false, latency: 562.5, downloadThroughput: (1.44e6) / 8, uploadThroughput: (675e3) / 8 };
const SLOWER_CPU = 4;

const TYPES: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".json": "application/json",
};
const COMPRESSED = new Set([".html", ".js", ".css", ".svg", ".json"]);

/** What the service worker fetched: a page's own list of requests doesn't have it. The browser takes from what it has already, so what arrives here really came over the line. */
const forWorker: File[] = [];

/** The built page, compressed as Cloudflare does it (brotli; `wrangler dev` sends it as it is), and the game's server behind it. */
function serve(page: string): void {
  const files = new Map<string, Buffer>();
  const read = (path: string): Buffer => {
    let body = files.get(path);
    if (!body) {
      body = readFileSync(path);
      if (COMPRESSED.has(extname(path))) body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
      files.set(path, body);
    }
    return body;
  };
  const pass = (asked: IncomingMessage) => ({ host: "127.0.0.1", port: GAME_PORT, path: asked.url, method: asked.method, headers: asked.headers });
  const server = createServer((asked, answer) => {
    const path = normalize(decodeURIComponent(new URL(asked.url!, "http://page").pathname));
    let file = join(page, path);
    if (path === "/health") return void asked.pipe(request(pass(asked), (got) => (answer.writeHead(got.statusCode!, got.headers), got.pipe(answer))));
    // A room's address and /local are the page itself, as the Worker answers them.
    if (!existsSync(file) || !statSync(file).isFile()) file = join(page, "index.html");
    const kind = extname(file);
    answer.writeHead(200, {
      "content-type": TYPES[kind] ?? "application/octet-stream",
      "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      ...(COMPRESSED.has(kind) ? { "content-encoding": "br" } : {}),
    });
    const body = read(file);
    if (/\/sw\.js$/.test(asked.headers.referer ?? "") || asked.headers["service-worker"]) forWorker.push({ name: path, bytes: body.length });
    answer.end(body);
  });
  server.on("upgrade", (asked, socket, head) => {
    const behind = connect(GAME_PORT, "127.0.0.1", () => {
      behind.write(`${asked.method} ${asked.url} HTTP/1.1\r\n${asked.rawHeaders.map((word, i) => (i % 2 ? `${word}\r\n` : `${word}: `)).join("")}\r\n`);
      behind.write(head);
      behind.pipe(socket).pipe(behind);
    });
    behind.on("error", () => socket.destroy());
    socket.on("error", () => behind.destroy());
  });
  server.listen(PORT, "127.0.0.1");
}

interface File {
  name: string;
  bytes: number;
}
interface Visit {
  /** Seconds from opening the page. */
  firstPaint: number;
  usable: number;
  /** What the page asked for itself, before what comes behind it (BEHIND_MARK in loading/pictures.ts); what had come when it could be used; and everything. */
  own: File[];
  files: File[];
  filesAll: File[];
  page: Devtools;
  shut: () => Promise<void>;
}
const kb = (files: readonly File[]): number => files.reduce((sum, file) => sum + file.bytes, 0) / 1000;

/** Opens an address as a phone that has never been here, and waits until `ready` is on the page, then until nothing more comes. */
async function visit(browser: Devtools, path: string, ready: string, slow: boolean, saved?: string): Promise<Visit> {
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
  const page = await Devtools.connect(`ws://127.0.0.1:${DEBUG_PORT}/devtools/page/${targetId}`, scratch);
  const names = new Map<string, string>();
  const files: File[] = [];
  let last = Date.now();
  page.listeners.push((method, params) => {
    if (method === "Network.requestWillBeSent") {
      names.set(params.requestId, params.request.url);
      last = Date.now();
    }
    if (method === "Network.dataReceived") last = Date.now();
    if (method === "Network.loadingFinished" && names.get(params.requestId)?.startsWith("http")) {
      files.push({ name: new URL(names.get(params.requestId)!).pathname, bytes: params.encodedDataLength });
      last = Date.now();
    }
  });
  await Promise.all(["Network", "Page", "Runtime"].map((domain) => page.send(`${domain}.enable`)));
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  if (slow) {
    await page.send("Network.emulateNetworkConditions", SLOW_4G);
    await page.send("Emulation.setCPUThrottlingRate", { rate: SLOWER_CPU });
  }
  // When the page can be used, seen from inside it: asking from here would add the asking.
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `${saved ? `if (location.protocol.startsWith("http")) localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(saved)});` : ""}
      const look = () => { const el = document.querySelector(${JSON.stringify(ready)}); if (el && !el.disabled) window.usableAt = performance.now(); else requestAnimationFrame(look); }; requestAnimationFrame(look);`,
  });
  await page.send("Page.navigate", { url: `http://127.0.0.1:${PORT}${path}` });
  await waitFor(`${path} to be usable`, () => page.evaluate<boolean>(`window.usableAt !== undefined`), slow ? 90_000 : 25_000).catch(async (error: Error) => {
    throw new Error(`${error.message}. The page says: "${await page.evaluate<string>(`document.body.innerText.replace(/\\s+/g, " ").slice(0, 200)`)}"`);
  });
  const until = [...files];
  const times = await page.evaluate<{ paint: number; usable: number }>(`({ paint: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0, usable: window.usableAt })`);
  let count = 0;
  // On a slow line the rest takes a minute: only its beginning is timed.
  if (!slow) await waitFor(`${path} to have all it fetches`, async () => {
    if (count !== forWorker.length) last = Date.now();
    count = forWorker.length;
    // The service worker starts once the pictures have been at rest for two seconds (app/useApp.ts).
    return Date.now() - last > 4000;
  }, 180_000);
  const own = await page.evaluate<string[]>(`(() => { const behind = performance.getEntriesByName("pictures-behind")[0]?.startTime ?? Infinity; return [location.href, ...performance.getEntriesByType("resource").filter((file) => file.startTime < behind).map((file) => file.name)].map((url) => new URL(url).pathname); })()`);
  return {
    firstPaint: times.paint / 1000,
    usable: times.usable / 1000,
    own: files.filter((file) => own.includes(file.name)),
    files: until,
    filesAll: [...files],
    page,
    shut: async () => {
      // The page goes first: letting go of it takes the phone's size away, and it would then ask for a computer's pictures.
      await browser.send("Target.disposeBrowserContext", { browserContextId });
      page.close();
    },
  };
}

/** How smoothly the dice roll and the piece moves: frames a second over four seconds after the tap, and the longest wait for one. */
const ROLL = `new Promise((done) => {
  const at = [];
  const next = (now) => { at.push(now); now - at[0] < 4000 ? requestAnimationFrame(next) : done({ fps: (at.length - 1) / ((now - at[0]) / 1000), longest: Math.max(...at.slice(1).map((t, i) => t - at[i])) }); };
  document.querySelector(".dice--tap").click();
  requestAnimationFrame(next);
})`;

const HOME_READY = ".home__play";
const GAME_READY = ".game--phone .dice--tap";
const median = (numbers: readonly number[]): number => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)]!;

async function main(): Promise<boolean> {
  await buildGame(root, scratch);
  serve(join(scratch, "page"));
  await startGame(root, scratch, GAME_PORT);
  start(findChrome(), ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--mute-audio", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank"], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  const { webSocketDebuggerUrl } = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).json()) as { webSocketDebuggerUrl: string };
  const browser = await Devtools.connect(webSocketDebuggerUrl, scratch);

  const home = await visit(browser, "/", HOME_READY, false);
  // Before it is closed: that takes the phone's size away, and the page then asks for a computer's pictures.
  const kept = forWorker.splice(0);
  await home.shut();
  forWorker.length = 0;
  const game = await visit(browser, "/local?seed=scenario", GAME_READY, false, SCENARIOS.trade());
  const keptToo = [...forWorker];
  await game.shut();
  const measured: Record<Measured, File[]> = {
    "Home page": home.own,
    "Home page, with what comes behind it": home.filesAll,
    "Home page, and what is kept for no internet": [...home.filesAll, ...kept],
    "A game, until the dice": game.files,
    "A game, with its walking pieces": game.filesAll,
    "A game, and every piece kept for no internet": [...game.filesAll, ...keptToo],
  };
  console.log("What a phone downloads the first time (KB, compressed as Cloudflare does)\n");
  let ok = true;
  for (const [name, budget] of Object.entries(BUDGETS) as Array<[Measured, number]>) {
    const files = measured[name];
    const size = kb(files);
    if (size > budget) ok = false;
    console.log(`  ${size > budget ? "✗" : "✓"} ${name.padEnd(45)} ${size.toFixed(0).padStart(5)} of ${budget}  (${files.length} files)`);
    if (size > budget || options.list) for (const file of [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 12)) console.log(`      ${(file.bytes / 1000).toFixed(0).padStart(5)}  ${file.name}`);
  }

  if (options.time) {
    console.log(`\nOn a slow phone (slow 4G, a processor ${SLOWER_CPU} times slower), the middle of ${options.rounds} visits`);
    for (const [name, path, ready, saved] of [["Home page", "/", HOME_READY, undefined], ["A game", "/local?seed=scenario", GAME_READY, SCENARIOS.trade()]] as const) {
      const visits: Array<{ paint: number; usable: number; fps?: number; longest?: number }> = [];
      for (let round = 0; round < Number(options.rounds); round++) {
        const seen = await visit(browser, path, ready, true, saved);
        const roll = saved ? await seen.page.evaluate<{ fps: number; longest: number }>(ROLL) : undefined;
        visits.push({ paint: seen.firstPaint, usable: seen.usable, ...roll });
        await seen.shut();
      }
      const of = (pick: (v: (typeof visits)[number]) => number) => median(visits.map(pick));
      console.log(`  ${name.padEnd(12)} something to see after ${of((v) => v.paint).toFixed(1)} s, usable after ${of((v) => v.usable).toFixed(1)} s${saved ? `; the dice and a move at ${of((v) => v.fps!).toFixed(0)} frames a second, the longest wait for one ${of((v) => v.longest!).toFixed(0)} ms` : ""}`);
    }
  }
  console.log(ok ? "\nSize check: all within their budgets" : "\nSize check: FAILED, over budget (the largest files are listed)");
  return ok;
}

let ok = false;
// Stuck (a computer out of memory, say), it stops what it started and says so.
const limit = (options.time ? 420 : 120) * 1000;
try {
  ok = await Promise.race([main(), sleep(limit).then(() => Promise.reject(new Error(`Still not done after ${limit / 1000} s`)))]);
} catch (error) {
  console.error(error);
} finally {
  stopAll();
  await sleep(300);
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
