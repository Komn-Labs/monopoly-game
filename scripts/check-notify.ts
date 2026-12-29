/**
 * Calling a player back to their game (13.9): `npm run check:notify`, about a minute. Nothing in it is pretended: the built page
 * and server with a key pair made for this run, and headless Chrome, which gets its address from Google's push service as a
 * player's does. Uma, on a phone, opens the home page and joins Ann's room with its code:
 *
 *   - the bell in the waiting room turns notifications on; nothing there is too small to tap;
 *   - with the page hidden she is told that the game started, and later that it is her turn; back in the game they are gone;
 *   - a tap on it brings the page that has the game to the front, and opens no second one;
 *   - while she looks at the game she is told nothing;
 *   - with the page closed on her turn, she is told when 20 seconds are left;
 *   - turned off, she is told nothing more.
 *
 * It needs the internet. When Google gives Chrome no address at all, that isn't the game's fault: the check says so and stops
 * without failing (on GitHub as a warning on the pull request).
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { newPushKeys } from "../server/src/push.js";
import { Devtools, HOME_NAME, PLAY_STEP, agree, buildGame, createRoom, findChrome, openHomePart, reachable, sleep, start, startGame, stopAll, waitFor } from "./browserTools.js";
import { auditSizes, resize } from "./phoneTools.js";

const { values: options } = parseArgs({ options: { shots: { type: "string" } } });
const PORT = 5182;
const DEBUG_PORT = 9339;
const root = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "notify-check-"));
const site = `http://127.0.0.1:${PORT}`;

/** On GitHub a line on the pull request, which doesn't fail it. */
const WARNING = process.env.GITHUB_ACTIONS ? "::warning::" : "  ";

const problems: string[] = [];
const problem = (message: string): void => void (problems.includes(message) || problems.push(message));

const press = (selector: string, text = "") => `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length > 0 && !e.disabled && e.textContent.includes(${JSON.stringify(text)})); el?.click(); return !!el; })()`;
const type = (selector: string, text: string) => `(() => { const input = document.querySelector(${JSON.stringify(selector)}); input.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)}); input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`;
const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);

let browser: Devtools;
/** `apart`: in a browser of their own, so that one player's page neither hides the other's nor shares anything with it. */
async function open(name: string, path: string, apart = false): Promise<{ page: Devtools; close: () => Promise<void> }> {
  const context = apart ? { browserContextId: (await browser.send("Target.createBrowserContext")).browserContextId } : {};
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", ...context });
  const page = await Devtools.connect(`ws://127.0.0.1:${DEBUG_PORT}/devtools/page/${targetId}`, options.shots ?? scratch);
  page.listeners.push((method, params) => {
    if (method === "Runtime.exceptionThrown") problem(`${name}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && (params.type === "error" || params.type === "warning")) problem(`${name}: the console says: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  });
  await Promise.all(["Runtime", "Page"].map((domain) => page.send(`${domain}.enable`)));
  await resize(page, "phone");
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.send("Page.navigate", { url: site + path });
  return {
    page,
    close: async () => {
      await browser.send("Target.closeTarget", { targetId });
      page.close();
    },
  };
}

/** The notices on the phone now, as words. Read from another page of the site: the room's own may be closed. */
const shownIn = (page: Devtools) => page.evaluate<string[]>(`navigator.serviceWorker.ready.then((worker) => worker.getNotifications()).then((all) => all.map(({ title, body }) => title + " | " + body))`);

/**
 * What the real service worker does at a tap on the notice that is there. A tap can't be made here, and only a real one may open or
 * focus a page: those two are written down instead of done. The notice stays.
 */
async function tapped(): Promise<string[]> {
  const list = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
  // Each player's browser has a worker of its own, in no fixed order: the one that shows a notice is hers.
  for (const { webSocketDebuggerUrl } of list.filter(({ type, url }) => type === "service_worker" && url.startsWith(site))) {
    const worker = await Devtools.connect(webSocketDebuggerUrl, scratch);
    // The notice is read once, and that one is tapped: read a second time it was gone, twice on a slow computer of GitHub's.
    const tap = await worker.evaluate<{ did: string[]; vanished: boolean } | null>(`(async () => {
      const [notification] = await registration.getNotifications();
      if (!notification) return null;
      const { title, body, tag, data } = notification;
      const vanished = (await registration.getNotifications()).length === 0;
      const did = [];
      const [open, focus] = [clients.openWindow, WindowClient.prototype.focus];
      clients.openWindow = async (url) => void did.push("open " + url);
      WindowClient.prototype.focus = async function () { did.push("focus the page loaded at " + new URL(this.url).pathname); return this; };
      dispatchEvent(new NotificationEvent("notificationclick", { notification }));
      for (let i = 0; i < 50 && did.length === 0; i++) await new Promise((done) => setTimeout(done, 100));
      clients.openWindow = open;
      WindowClient.prototype.focus = focus;
      await registration.showNotification(title, { body, tag, data, silent: true });
      return { did, vanished };
    })()`);
    worker.close();
    if (!tap) continue;
    // Nothing in the game closes a notice then, so why isn't known yet: said, with what Chrome did, and no reason to fail.
    if (tap.vanished) console.log(`${WARNING}The notice went by itself while the check read it. What Chrome did with notices:\n${happened.join("\n")}`);
    return tap.did;
  }
  throw new Error("No service worker that is running shows a notice");
}

/** What Chrome did with this browser's notices and pushes, in order, from its own record (the one its developer tools show). */
const happened: string[] = [];
async function record(page: Devtools): Promise<void> {
  page.listeners.push((method, params) => {
    if (method !== "BackgroundService.backgroundServiceEventReceived") return;
    const { timestamp, eventName, eventMetadata } = params.backgroundServiceEvent;
    happened.push(`    ${new Date(timestamp * 1000).toISOString().slice(11, 23)} ${eventName} ${eventMetadata.map(({ key, value }: { key: string; value: string }) => `${key}: ${value}`).join(", ")}`);
  });
  for (const service of ["notifications", "pushMessaging"]) {
    await page.send("BackgroundService.startObserving", { service });
    await page.send("BackgroundService.setRecording", { service, shouldRecord: true });
  }
}

/** Google's own part, with a key pair of no use: it also leaves an address behind that the game must not use. */
async function googleAnswers(page: Devtools): Promise<boolean> {
  const { publicKey } = await newPushKeys();
  const ask = () =>
    page.evaluate<string>(`(async () => {
      const worker = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(${JSON.stringify(publicKey)}.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
      // What a try before this one may have left half done.
      await (await worker.pushManager.getSubscription())?.unsubscribe();
      const made = worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).then(() => "", (error) => String(error));
      return Promise.race([made, new Promise((done) => setTimeout(() => done("no answer in 30 s"), 30_000))]);
    })()`);
  let why = await ask();
  for (let tries = 1; why && tries < 4; tries++) {
    await sleep(3000);
    why = await ask();
  }
  if (why) console.log(`${WARNING}NOT CHECKED: Google's push service gives this Chrome no address (${why})`);
  return !why;
}

async function main(): Promise<void> {
  const { publicKey, privateKey } = await newPushKeys();
  await buildGame(root, scratch);
  await startGame(root, scratch, PORT, { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey });
  start(findChrome(), ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--mute-audio", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank"], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  const { webSocketDebuggerUrl } = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).json()) as { webSocketDebuggerUrl: string };
  browser = await Devtools.connect(webSocketDebuggerUrl, scratch);
  // As a player who says yes to the browser's own question, which nobody can press here.
  await browser.send("Browser.grantPermissions", { origin: site, permissions: ["notifications"] });

  // Another app on Uma's phone, as far as the game can tell: with this page in front, the room's is hidden.
  const { page: elsewhere } = await open("Another page", "/");
  await waitFor("the service worker", () => elsewhere.evaluate<boolean>(`navigator.serviceWorker.getRegistration().then((worker) => !!worker?.active)`), 30_000);
  await record(elsewhere);
  if (!(await googleAnswers(elsewhere))) return;

  // ---- Two players in a room ----
  const sitDown = async (page: Devtools, name: string, go: () => Promise<unknown>) => {
    await waitFor(`${name}'s page`, () => page.evaluate<boolean>(`document.querySelector(".home__play")?.disabled === false`), 20_000);
    await page.evaluate(type(HOME_NAME, name));
    await go();
    await waitFor(`the waiting room or the terms for ${name}`, async () => (await there(page, ".terms")) || (await there(page, ".room .room-code")), 15_000);
    if (await there(page, ".terms")) await agree(page);
    await waitFor(`the waiting room for ${name}`, () => there(page, ".room .room-code"), 15_000);
  };
  const { page: ann } = await open("Ann", "/", true);
  await sitDown(ann, "Ann", () => createRoom(ann));
  const code = (await ann.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
  // By the code, from the home page: the address this page was loaded with is not the room's (as in the installed game, always).
  const uma = await open("Uma", "/");
  await uma.page.send("Page.bringToFront");
  await sitDown(uma.page, "Uma", async () => {
    await openHomePart(uma.page, "code");
    await uma.page.evaluate(type(".home__code", code));
    await waitFor("Join", () => uma.page.evaluate<boolean>(press("button", "Join")), 20_000);
  });

  // ---- The bell ----
  const bell = `[aria-label^="Notifications are"]`;
  await waitFor("the bell in the waiting room", () => there(uma.page, bell), 20_000);
  await auditSizes(uma.page, "The waiting room with the bell", "phone", problem);
  await uma.page.evaluate(press(bell));
  await waitFor("the bell's sheet", () => there(uma.page, ".notify-about"), 5000);
  await auditSizes(uma.page, "The sheet about notifications", "phone", problem);
  if (options.shots) await pictures(uma.page, "bell-sheet");
  await uma.page.evaluate(press(".notify-about__go", "Turn on"));
  await waitFor("notifications to be on", () => there(uma.page, `[aria-label="Notifications are on"]`), 45_000);
  await uma.page.evaluate(`history.back()`);
  await waitFor("Back to close the sheet", async () => !(await there(uma.page, ".notify-about")), 5000).catch(() => problem("Back doesn't close the sheet about notifications"));
  if (options.shots) await pictures(uma.page, "bell-on");
  console.log("  the bell in the waiting room turned notifications on, with a real address from Google");

  const hide = async () => {
    await elsewhere.send("Page.bringToFront");
    await waitFor("the room's page to be hidden", () => uma.page.evaluate<boolean>(`document.hidden`), 5000);
    await sleep(500); // The server hears of it.
  };
  const comeBack = async () => {
    await uma.page.send("Page.bringToFront");
    await waitFor("the room's page to be shown", () => uma.page.evaluate<boolean>(`!document.hidden`), 5000);
  };
  const told = async (what: string, wanted: (shown: string[]) => boolean, longestMs = 15_000) => {
    let shown: string[] = [];
    const from = Date.now();
    await waitFor(what, async () => wanted((shown = await shownIn(elsewhere))), longestMs).catch(() => {
      throw new Error(`${what}: not told within ${longestMs / 1000} s. On the phone: ${JSON.stringify(shown)}`);
    });
    return { shown, ms: Date.now() - from };
  };
  const turnOfUma = (page: Devtools) => page.evaluate<boolean>(`document.querySelector(".phone-player--current .phone-player__name, .phone-player--current")?.textContent.includes("Uma") ?? false`);
  const playUntil = async (what: string, done: () => Promise<boolean>, players: Devtools[], longestMs = 60_000) => {
    const end = Date.now() + longestMs;
    while (!(await done())) {
      if (Date.now() > end) throw new Error(`Playing on, ${what} never came. Ann's screen says: ${await ann.evaluate<string>(`document.body.innerText.slice(0, 200).replaceAll("\\n", " ")`)}`);
      for (const page of players) await page.evaluate(PLAY_STEP);
      await sleep(200);
    }
  };

  // ---- Hidden: the start, and her turn ----
  await hide();
  await waitFor("Start", () => ann.evaluate<boolean>(press(".room__start")), 15_000);
  // Her address is seconds old: Google may not know it yet, and the server then sends it again for 30 s.
  const begun = await told("The game's start", (shown) => shown.some((one) => one.startsWith("The game has started") && one.includes(code)), 40_000);
  if (!begun.shown[0]!.includes("your turn")) await playUntil("Uma's turn", async () => (await shownIn(elsewhere)).some((one) => one.startsWith("It’s your turn")), [ann]);
  const turn = await shownIn(elsewhere);
  if (turn.length !== 1) problem(`One notice should take the place of the other; on the phone: ${JSON.stringify(turn)}`);
  if (!(await turnOfUma(ann))) problem("Uma was told it is her turn, and on Ann's screen it isn't");
  console.log(`  hidden: told of the start after ${begun.ms} ms (${begun.shown[0]}), and of her turn`);

  const did = await tapped();
  if (did.length !== 1 || !did[0]!.startsWith("focus")) problem(`A tap on the notice should bring Uma's page to the front; it does: ${JSON.stringify(did)}`);
  else console.log("  a tap on the notice brings the page with the game to the front");

  // ---- Back: gone, and nothing while she looks ----
  await comeBack();
  await waitFor("the notices to go once she is back", async () => (await shownIn(elsewhere)).length === 0, 5000).catch(() => problem("Back in the game, the notice is still there"));
  if (options.shots) {
    await sleep(800);
    await pictures(uma.page, "away-sheet");
  }
  const heard: string[] = [];
  const turns = new Set<boolean>();
  const looked = Date.now() + 15_000;
  while (Date.now() < looked || turns.size < 2) {
    if (Date.now() > looked + 45_000) throw new Error("While Uma looks, the turn never changes");
    for (const page of [ann, uma.page]) await page.evaluate(PLAY_STEP);
    turns.add(await turnOfUma(ann));
    heard.push(...(await shownIn(elsewhere)));
    await sleep(200);
  }
  if (heard.length > 0) problem(`While she looked at the game she was told: ${heard[0]}`);
  console.log("  back in the game: the notice went, and none came while she looked");

  // ---- Closed on her turn: the clock's warning ----
  await playUntil("Uma's turn", () => turnOfUma(ann), [ann, uma.page]);
  await uma.close();
  const late = await told("The clock's warning", (shown) => shown.some((one) => one.startsWith("20 seconds left")), 25_000);
  console.log(`  her page closed on her turn: told of the last 20 seconds after ${Math.round(late.ms / 1000)} s`);

  // ---- Back in the seat from a new page, as a tap on it opens one; then off ----
  const back = await open("Uma again", `/room/${code}`);
  await back.page.send("Page.bringToFront");
  await waitFor("the way back to her seat", () => back.page.evaluate<boolean>(press("button", "Go back to your game")), 15_000);
  await waitFor("the game again", () => there(back.page, ".phone-top"), 15_000);
  await waitFor("the notice to go once she is back in her seat", async () => (await shownIn(elsewhere)).length === 0, 8000).catch(() => problem("Back in her seat from a new page, the notice is still there"));
  await waitFor("the end of what she missed", () => back.page.evaluate<boolean>(press(".away__go")), 8000).catch(() => undefined);
  await back.page.evaluate(press(".phone-top [aria-label=Menu]"));
  await waitFor("the menu, which says that notifications are on", () => there(back.page, ".game-menu [aria-pressed=true]"), 5000);
  await auditSizes(back.page, "The menu with the switch for notifications", "phone", problem);
  if (options.shots) await pictures(back.page, "menu");
  await back.page.evaluate(press(".game-menu button", "Notifications on"));
  await waitFor("the menu to say that they are off", () => back.page.evaluate<boolean>(`[...document.querySelectorAll(".game-menu button")].some((one) => one.textContent === "Notifications off")`), 5000);
  await back.page.evaluate(press(".sheet__close"));
  await playUntil("Ann's turn", async () => !(await turnOfUma(ann)), [ann, back.page]);
  await elsewhere.send("Page.bringToFront");
  await playUntil("Uma's turn", () => turnOfUma(ann), [ann]);
  await sleep(4000);
  const quiet = await shownIn(elsewhere);
  if (quiet.length > 0) problem(`Turned off, and still told: ${quiet[0]}`);
  console.log("  back in her seat from a new page; turned off in the menu, she is told nothing");
}

const THREE = ["small phone", "phone", "phone sideways"] as const;
async function pictures(page: Devtools, name: string): Promise<void> {
  for (const size of THREE) {
    await resize(page, size);
    await sleep(600);
    await page.screenshot(`${name}-${size.replaceAll(" ", "-")}`);
  }
  await resize(page, "phone");
  await sleep(300);
}

// Stuck (a computer out of memory, say), it stops what it started and says so.
const LIMIT_S = 300;
try {
  await Promise.race([main(), sleep(LIMIT_S * 1000).then(() => Promise.reject(new Error(`Still not done after ${LIMIT_S} s`)))]);
} catch (error) {
  problem(error instanceof Error ? error.message : String(error));
} finally {
  stopAll();
  await sleep(300);
  rmSync(scratch, { recursive: true, force: true });
}
if (problems.length > 0) console.log(`\nProblems (${problems.length}):\n${problems.map((p) => `  ✗ ${p}`).join("\n")}\n  What Chrome did with notices:\n${happened.join("\n")}`);
console.log(problems.length > 0 ? "\nNotifications check: FAILED" : "\nNotifications check: finished with no problems");
process.exit(problems.length > 0 ? 1 : 0);
