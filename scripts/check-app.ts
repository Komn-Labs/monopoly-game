/**
 * The game as an app on the home screen (13.8): `npm run check:app`. In headless Chrome, on a phone, with the built page and the
 * real server:
 *
 *   - Chrome finds nothing wrong with the manifest, and calls the page installable;
 *   - on an iPhone "Install the app" opens a sheet that shows how, with nothing too small to tap, and Back closes it;
 *   - with the server switched off, a page opened anew is there at once, and a game on one phone starts, plays with all its
 *     pictures, and is still there after a reload;
 *   - a new version (the same files under another name, as a deploy makes them) shows "New version: Update" on the home page and
 *     never over a game, and pressing it opens the new one, its
 *     manifest with it (so a new name or icon reaches who has the game already);
 *   - a page forgotten by a tab that slept through the update is kept again;
 *   - put on the home screen, all pictures of a game are fetched at once, not at the first opening from there;
 *   - a server with new rules changes the page to its version by itself: one opened after that, and all that were open.
 */
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gameVersion } from "./gameVersion.js";
import { Devtools, PLAY_STEP, buildGame, findChrome, reachable, sleep, start, startGame, stop, stopAll, waitFor } from "./browserTools.js";
import { auditSizes, resize } from "./phoneTools.js";

const PORT = 5181;
const DEBUG_PORT = 9338;
const root = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "app-check-"));
const site = `http://127.0.0.1:${PORT}`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

const problems: string[] = [];
const problem = (message: string): void => void (problems.includes(message) || problems.push(message));

/** The game version of the page and the server now. */
let rulesNow = gameVersion();
/** What a deploy leaves: the page's script under a new name, the page and the service worker that go with it, and with `rules` another game version in both the page and the server. */
function deploy(round: string, rules?: string): string {
  const page = join(scratch, "page");
  const files = readdirSync(join(page, "assets"));
  const old = files.find((name) => /^index-.*\.js$/.test(name))!;
  const next = `index-round${round}.js`;
  renameSync(join(page, "assets", old), join(page, "assets", next));
  const change = (path: string, of: (text: string) => string) => writeFileSync(path, of(readFileSync(path, "utf8")));
  change(join(page, "index.html"), (text) => text.replaceAll(old, next));
  change(join(page, "sw.js"), (text) => text.replaceAll(old, next).replace(/(["'`]?name["'`]?:\s*["'`])[0-9a-z]{12}/, `$1round${round.padStart(7, "0")}`));
  change(join(page, "manifest.webmanifest"), (text) => text.replace(/"description":"[^"]*"/, `"description":"Round ${round}"`));
  if (rules) for (const path of [join(page, "assets", next), join(scratch, "server", "worker.js")]) change(path, (text) => text.replaceAll(rulesNow, rules));
  if (rules) rulesNow = rules;
  return next;
}

const press = (selector: string, text = "") => `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length > 0 && !e.disabled && e.textContent.includes(${JSON.stringify(text)})); el?.click(); return !!el; })()`;
const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);
const ready = (page: Devtools) => waitFor("the home page", () => page.evaluate<boolean>(`document.querySelector(".home__play")?.disabled === false`), 25_000);
const script = (page: Devtools) => page.evaluate<string>(`document.querySelector("script[type=module]").src.split("/").pop()`);
/** The files the service worker keeps now, by name. */
const KEPT = `(async () => { const names = []; for (const store of await caches.keys()) for (const file of await (await caches.open(store)).keys()) names.push(new URL(file.url).pathname); return names; })()`;

/** The pictures among them of 300 KB or more: only the sheets of a piece's walk are that big. */
const BIG_PICTURES = `(async () => { const big = []; for (const store of await caches.keys()) { const files = await caches.open(store); for (const file of await files.keys()) { const { size, type } = await (await files.match(file, { ignoreVary: true })).blob(); if (type.startsWith("image/") && size >= 300_000) big.push(new URL(file.url).pathname + " (" + Math.round(size / 1000) + " KB)"); } } return big; })()`;

/** `silent`: the server is off or changing, so failed connections are no fault. */
let silent = false;
async function open(path: string, userAgent?: string): Promise<Devtools> {
  const target = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const page = await Devtools.connect(target.webSocketDebuggerUrl, scratch);
  page.listeners.push((method, params) => {
    if (method === "Runtime.exceptionThrown") problem(`Script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && params.type === "error" && !silent) problem(`Console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  });
  await Promise.all(["Runtime", "Page", "Network"].map((domain) => page.send(`${domain}.enable`)));
  if (userAgent) {
    await page.send("Emulation.setUserAgentOverride", { userAgent });
    // Safari never offers to install; this Chrome would.
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.addEventListener("beforeinstallprompt", (event) => event.stopImmediatePropagation(), true)` });
  }
  await resize(page, "phone");
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.send("Page.bringToFront");
  await page.send("Page.navigate", { url: site + path });
  return page;
}

const shut = async (page: Devtools): Promise<void> => {
  // It answers, or is gone before it can.
  await Promise.race([page.send("Page.close").catch(() => {}), sleep(1000)]);
  page.close();
};

async function installable(): Promise<Devtools> {
  const page = await open("/");
  await ready(page);
  const { errors, data } = await page.send("Page.getAppManifest");
  if (errors.length > 0 || !data) problem(`Chrome finds faults in the manifest: ${JSON.stringify(errors)}`);
  // The service worker comes after the page has all of its own; then it keeps a game's pictures.
  const kept = await atRest(page);
  const { installabilityErrors } = await page.send("Page.getInstallabilityErrors");
  if (installabilityErrors.length > 0) problem(`Chrome doesn't call the page installable: ${installabilityErrors.map((e: any) => e.errorId).join(", ")}`);
  // The admin page is only for who opens it (client/src/admin/index.tsx).
  if (kept.some((name) => name.includes("AdminPage"))) problem("Every player's phone downloads the admin page");
  // A look at the home page doesn't fetch every piece of the game (13.7).
  if (kept.some((name) => name.includes("player-"))) problem("A look at the home page has every piece's pictures kept");
  const big = await page.evaluate<string[]>(BIG_PICTURES);
  if (big.length > 0) problem(`The big pictures of walks are kept though nobody played them: ${big.join(", ")}`);
  console.log(`  the manifest is right, Chrome calls the page installable, and ${kept.length} files are kept`);
  return page;
}

/** What is kept, once nothing more comes. */
async function atRest(page: Devtools, until: (names: string[]) => boolean = (names) => names.length > 10): Promise<string[]> {
  let kept: string[] = [];
  await waitFor("the game to be kept", async () => {
    const names = await page.evaluate<string[]>(KEPT);
    const done = names.length === kept.length && until(names);
    kept = names;
    await sleep(700);
    return done;
  }, 40_000);
  return kept;
}

/** An iPhone's home-screen app has no Back at all, so each page must have its own way to the home page, big enough to tap. */
async function noBrowserBar(): Promise<void> {
  const page = await open("/");
  await ready(page);
  const home = async (what: string) => {
    await waitFor(`the home page from ${what}`, () => there(page, ".home__play"), 10_000).catch(() => problem(`${what} has no way of its own to the home page`));
    await page.evaluate(`document.activeElement?.blur()`);
  };
  for (const [link, back] of [["Privacy policy", ".legal-page__back"], ["Terms of use", ".legal-page__back"], ["Play on one screen", ".setup__online"]] as const) {
    await waitFor(link, () => page.evaluate<boolean>(press(".legal-links a, .front__corner", link)), 5000);
    await waitFor(`the page of "${link}"`, () => there(page, back), 15_000);
    await page.evaluate(press(back));
    await home(`"${link}"`);
  }
  await page.evaluate(press(".front__corner", "Play on one screen"));
  await waitFor("Start game", () => page.evaluate<boolean>(press(".setup__start", "Start game")), 15_000);
  await waitFor("the game", () => there(page, ".phone-top"), 15_000);
  const saved = `localStorage.getItem("boardGame.localGame")`;
  const before = await page.evaluate<string>(saved);
  await page.evaluate(press(".phone-top button"));
  await waitFor("the game's menu", () => page.evaluate<boolean>(press(".sheet .game-menu button", "Home page")), 5000);
  await home("a game on one screen");
  if ((await page.evaluate<string>(saved)) !== before) problem("Going to the home page changed the game on one screen");
  await page.evaluate(press(".front__corner", "Play on one screen"));
  await waitFor("the same game", () => there(page, ".phone-top"), 10_000).catch(() => problem("The home page doesn't lead back to the game on one screen"));
  // Who plays on one screen has all of it for a day without internet.
  const kept = await atRest(page, (names) => names.some((name) => name.includes("player-")));
  await page.evaluate(`localStorage.removeItem("boardGame.localGame")`);
  console.log(`  every page has its own way to the home page, a game too, and it waits there; ${kept.length} files are kept for playing without internet`);
  await shut(page);
}

/** Chrome tells the page that the game is on the home screen now; the page itself stays in the browser. */
async function justInstalled(): Promise<void> {
  const page = await open("/privacy");
  await page.evaluate(`(async () => { for (const name of await caches.keys()) { const store = await caches.open(name); for (const file of await store.keys()) if (file.url.includes("player-")) await store.delete(file); } })()`);
  await page.send("Page.navigate", { url: site });
  await ready(page);
  if ((await atRest(page)).some((name) => name.includes("player-"))) return problem("The check for a game just installed is no check: its pictures are here already");
  await page.evaluate(`window.dispatchEvent(new Event("appinstalled"))`);
  await atRest(page, (names) => names.some((name) => name.includes("player-"))).then(
    () => console.log("  put on the home screen, the game fetches all it needs for playing without internet"),
    () => problem("Put on the home screen, the game doesn't fetch the pieces' pictures: with no internet they are missing"),
  );
  await shut(page);
}

async function onAnIPhone(): Promise<void> {
  const page = await open("/", IPHONE);
  await ready(page);
  await auditSizes(page, "The home page on an iPhone", "phone", problem);
  if (!(await page.evaluate<boolean>(press("button", "Install the app")))) return problem("On an iPhone the home page has no \"Install the app\"");
  await waitFor("the sheet", () => there(page, ".install"), 3000);
  await auditSizes(page, "The sheet that shows how to install", "phone", problem);
  await page.evaluate(`history.back()`);
  await sleep(400);
  if (await there(page, ".install")) problem("Back doesn't close the sheet that shows how to install");
  await shut(page);
  console.log("  on an iPhone a sheet shows how, and Back closes it");
}

async function withNoServer(): Promise<Devtools> {
  silent = true;
  const page = await open("/");
  await waitFor("the page with no server", () => there(page, ".front__corner"), 8000);
  await page.evaluate(press(".front__corner", "Play on one screen"));
  await waitFor("the setup page", () => there(page, ".setup__start"), 15_000);
  await page.evaluate(press(".setup__start", "Start game"));
  await waitFor("the game", () => there(page, ".phone-top"), 15_000);
  const turn = () => page.evaluate<number>(`JSON.parse(localStorage.getItem("boardGame.localGame")).state.turn.number`);
  const until = Date.now() + 30_000;
  while (Date.now() < until && (await turn()) < 3) {
    await page.evaluate(PLAY_STEP);
    await sleep(150);
  }
  if ((await turn()) < 3) problem(`With no server the game doesn't go on: still turn ${await turn()}`);
  const empty = await page.evaluate<string[]>(`[...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src.split("/").pop())`);
  if (empty.length > 0) problem(`With no server pictures are missing: ${empty.join(", ")}`);
  await page.send("Page.reload");
  await waitFor("the game after a reload", () => there(page, ".phone-top"), 15_000).catch(() => problem("With no server a reload loses the page"));
  console.log("  with the server off the page opens, a game starts and plays with its pictures, and is there after a reload");
  return page;
}

/** As a page does when it is looked at after an hour (updates.ts). */
const LOOK_FOR_NEW = `navigator.serviceWorker.getRegistration().then((registration) => registration.update()).then(() => true)`;

async function newVersion(game: Devtools, name: string): Promise<void> {
  const page = await open("/");
  await ready(page);
  if ((await script(page)) === name) problem("The page didn't open from what is kept, but from the server");
  await page.evaluate(LOOK_FOR_NEW);
  await waitFor("the bar for a new version", () => there(page, ".update-bar"), 15_000);
  await auditSizes(page, "The home page with a new version", "phone", problem);
  // The same worker waits for every tab: the one with a game says nothing.
  if (await game.evaluate<boolean>(`(document.querySelector(".update-bar")?.getClientRects().length ?? 0) > 0`)) problem("The bar for a new version lies over a game");
  await page.send("Page.bringToFront");
  await page.evaluate(press(".update-bar__go"));
  await waitFor("the new version", async () => (await script(page).catch(() => "")) === name, 15_000);
  await ready(page);
  if (await there(page, ".update-bar")) problem("The bar for a new version is still there after the update");
  if (!(await there(game, ".phone-top"))) problem("Updating in one tab took the game in another away");
  const { data } = await page.send("Page.getAppManifest");
  if (!data?.includes("Round 2")) problem("After the update Chrome still gets the manifest of the version before");
  // What a tab does that slept through the update and finds nothing new: it must not cost this version its page.
  const keptPage = `(async () => { for (const name of await caches.keys()) if (await (await caches.open(name)).match("/taken-over")) { const page = await (await caches.open(name)).match("/", { ignoreVary: true }); if ((await page?.text())?.includes(${JSON.stringify(name)})) return true; } return false; })()`;
  await page.evaluate(`navigator.serviceWorker.ready.then(({ active }) => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => done(true); active.postMessage({ ask: "forgetPage" }, [port2]); }))`);
  if (await page.evaluate<boolean>(keptPage)) problem("The check for a forgotten page is no check: it is still kept");
  await page.send("Page.reload");
  await ready(page);
  if (!(await page.evaluate<boolean>(keptPage))) problem("A page once forgotten is never kept again: the game no longer opens without internet");
  await shut(page);
  console.log('  a new version shows "Update" on the home page only, and opens when pressed');
}

async function newRules(page: Devtools, name: string, what: string): Promise<void> {
  await waitFor("the page to change to the new rules by itself", async () => (await script(page).catch(() => "")) === name, 40_000).catch(async (error) => {
    throw new Error(`${error.message}. It shows: ${await page.evaluate<string>(`document.body.innerText.slice(0, 200).replaceAll("\\n", " ")`)}`);
  });
  await ready(page);
  console.log(`  ${what}`);
}

async function switchOff(server: Parameters<typeof stop>[0]): Promise<void> {
  stop(server);
  await waitFor("the server to be off", () => fetch(`${site}/health`).then(() => false, () => true), 10_000);
}

async function main(): Promise<void> {
  await buildGame(root, scratch);
  let server = await startGame(root, scratch, PORT);
  start(findChrome(), ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--mute-audio", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank"], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  const again = async () => {
    await switchOff(server);
    server = await startGame(root, scratch, PORT);
    silent = false;
  };

  await shut(await installable());
  await noBrowserBar();
  await justInstalled();
  await onAnIPhone();
  await switchOff(server);
  const game = await withNoServer();
  const second = deploy("2");
  await again();
  await newVersion(game, second);
  await shut(game);

  // Opened from what is kept, with the server already on new rules: as for most players after a deploy.
  silent = true;
  const third = deploy("3", "other-rules1");
  await again();
  silent = true;
  const page = await open("/");
  await newRules(page, third, "opened after a deploy with new rules, the page changes to it by itself");

  // And open in two tabs at the time of the deploy.
  const beside = await open("/local");
  await waitFor("the game in another tab", () => there(beside, ".phone-top"), 15_000);
  const other = await open("/");
  await ready(other);
  const fourth = deploy("4", "other-rules2");
  await again();
  silent = true;
  await Promise.all([page, other].map((tab, i) => newRules(tab, fourth, `open at the time of the deploy, tab ${i + 1} changes to it by itself`)));
  if (!(await there(beside, ".phone-top"))) problem("The one-screen game in another tab was taken away by an update it doesn't need");
}

// Stuck (a computer out of memory, say), it stops what it started and says so.
const LIMIT_S = 180;
try {
  await Promise.race([main(), sleep(LIMIT_S * 1000).then(() => Promise.reject(new Error(`Still not done after ${LIMIT_S} s`)))]);
} catch (error) {
  problem(error instanceof Error ? error.message : String(error));
} finally {
  stopAll();
  await sleep(300);
  rmSync(scratch, { recursive: true, force: true });
}
if (problems.length > 0) console.log(`\nProblems (${problems.length}):\n${problems.map((p) => `  ✗ ${p}`).join("\n")}`);
console.log(problems.length > 0 ? "\nApp check: FAILED" : "\nApp check: all passed");
process.exit(problems.length > 0 ? 1 : 0);
