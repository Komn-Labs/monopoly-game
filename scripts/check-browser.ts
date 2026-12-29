/**
 * The browser check: `npm run check:browser`.
 *
 * Plays a real game on the real page. It builds the page, starts the real
 * server, opens headless Chrome, presses Start game and then keeps pressing
 * the buttons a player would (buy, roll, end turn, the jail and tax choices)
 * for a while, and waits for cards, which close by themselves. While it plays it checks:
 *   - nothing is printed as an error in the console, and no script throws;
 *   - the game keeps moving (it is never stuck for long);
 *   - the game the page saves obeys the same state rules as `check:games`
 *     (money, buildings, jail, decks…);
 *   - when the page is quiet, the money on each player's card is what the
 *     engine says;
 *   - after a reload in the middle, the same game comes back.
 * Exits with 1 if anything is wrong. CI runs it on every pull request.
 *
 * It needs Chrome or Chromium: it uses CHROME_PATH, then the browsers on the
 * path, then the one Playwright cached (see CLAUDE.md "Checking the page").
 *
 * Options:
 *   --seconds <n>   how long to play (default 90)
 *   --seed <text>   the game's seed (default "browser-check")
 *   --players <n>   players, 2 to 6 (default 3)
 *   --theme <id>    the theme to play in (default: the first, Model city)
 *   --phone         play on a phone (a touch screen): the phone layout, always in Model city, with tap to roll and
 *                   sheets (8.4). The game goes on at four sizes, each a quarter of the time (13.10): a phone, a small
 *                   one, a phone turned sideways, a big one
 *   --part <part>   with --phone, one half of it, so CI can run both at once: "game" (one phone) or "online" (two
 *                   phones in a room, 13.1); default "all"
 *   --tablet        play on a tablet, upright (768 × 1024) and from halfway sideways (1180 × 820): the computer layout made
 *                   for a finger; then every window, taps, and two tablets online (13.6: check-tablet.ts)
 *   --people <n>    with --bots: how many seats are people (default 1; with more, they share the screen)
 *   --bots          one person against bots: seats after the people are computer players. Also fails if
 *                   a bot's turn shows buttons, a bot has no robot mark, the bots don't play, or
 *                   they don't carry on after a reload (12.5)
 *   --admin         instead of all that: an online game, and beside it the admin page, every page of it (14.8: check-admin.ts)
 *   --keep          leave the screenshots and files in the scratch folder
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_THEME, OFFERED_THEMES, THEMES, amountOwed, formatMoney, isThemeId, type GameState } from "../shared/src/index.js";
import { checkState } from "../shared/src/testing/gameCheck.js";
import { phoneOnline } from "./check-phone-online.js";
import { ADMIN_KEY, adminPages } from "./check-admin.js";
import { gameEnd } from "./check-game-end.js";
import { TABLET_LAYOUT, tablets } from "./check-tablet.js";
import { phoneGestures } from "./check-phone-gestures.js";
import { phonePages } from "./check-phone-pages.js";
import { phoneWindows } from "./check-phone-windows.js";
import { SIZES, type SizeName } from "./phoneTools.js";
import { Devtools, PLAY_STEP, buildGame, findChrome, reachable, sleep, start, startGame, stopAll, waitFor } from "./browserTools.js";

const { values: options } = parseArgs({
  options: {
    seconds: { type: "string", default: "90" },
    seed: { type: "string", default: "browser-check" },
    players: { type: "string", default: "3" },
    theme: { type: "string", default: DEFAULT_THEME },
    phone: { type: "boolean", default: false },
    part: { type: "string", default: "all" },
    tablet: { type: "boolean", default: false },
    bots: { type: "boolean", default: false },
    people: { type: "string", default: "1" },
    admin: { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
  },
});
const seconds = Number(options.seconds);
const playerCount = Number(options.players);
const peopleCount = Number(options.people);
if (!(seconds >= 5) || !(playerCount >= 2 && playerCount <= 6)) {
  console.error("--seconds must be at least 5 and --players from 2 to 6");
  process.exit(2);
}

if (!["all", "game", "online"].includes(options.part) || (options.part !== "all" && (!options.phone || options.bots))) {
  console.error('--part must be "all", "game" or "online", and goes with --phone, without --bots');
  process.exit(2);
}

if (!isThemeId(options.theme)) {
  console.error(`--theme must be one of ${THEMES.map((t) => t.id).join(", ")}`);
  process.exit(2);
}

const root = resolve(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "browser-check-"));
const PAGE_PORT = 5175;
const DEBUG_PORT = 9333;
const SAVE_KEY = "boardGame.localGame";
/** The sizes a phone's game is played at, one after the other: the player turns it, and nothing is lost (docs/MOBILE.md, section 4). */
const PLAYED_AT: readonly SizeName[] = ["phone", "small phone", "phone sideways", "big phone"];

const problems: string[] = [];
const problem = (message: string): void => {
  if (!problems.includes(message)) problems.push(message);
};
/** Gives up: presses Declare bankruptcy, then the same in the window that asks. False if it can't be pressed now. */
const GIVE_UP = `(async () => {
  // On a phone it is in the menu, a sheet that opens from the top.
  const menu = document.querySelector(".phone-top [aria-label=Menu]");
  if (menu && !document.querySelector(".sheet")) {
    menu.click();
    await new Promise((done) => setTimeout(done, 400));
  }
  const link = document.querySelector(".bankrupt-link:not(.bankrupt-link--blocked)");
  if (!link) {
    document.querySelector(".sheet__close")?.click();
    return false;
  }
  link.click();
  await new Promise((done) => setTimeout(done, 100));
  const go = document.querySelector(".question__go:not([disabled])");
  go?.click();
  return Boolean(go);
})()`;

/** Runs in the page as it loads again: notes the saved game as soon as the game is on the screen. */
const RELOADED_GAME = `(() => {
  const look = new MutationObserver(() => {
    if (!document.querySelector(".players, .phone-players")) return;
    look.disconnect();
    // The page saves what it loaded just after it shows it; a bot thinks far longer than this.
    setTimeout(() => sessionStorage.setItem("check.after", localStorage.getItem(${JSON.stringify(SAVE_KEY)}) ?? ""), 100);
  });
  look.observe(document, { childList: true, subtree: true });
})()`;

const PAGE_STATE = `(() => ({
  // Events still play while the action bar says it is busy (on a phone nothing shows it).
  idle: !document.querySelector(".action-bar[data-busy], .action-bar .roll-button[disabled]") && !document.querySelector(".dialog-backdrop"),
  // Beside the board on a computer; along the top on a phone.
  cards: [...document.querySelectorAll(".players .player, .phone-player")].map((el) => ({
    name: el.querySelector(".player__name, .phone-player__name")?.textContent ?? "",
    cash: [...(el.querySelector(".player__cash, .phone-player__cash")?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim(),
  })),
}))()`;

/** Words on a tile that run over its edge or over its set's colour. */
const TILE_WORDS_CUT = `[...document.querySelectorAll(".tile")].flatMap((tile) => {
  const box = tile.getBoundingClientRect(), strip = tile.querySelector(".tile__strip")?.getBoundingClientRect();
  return [...tile.querySelectorAll(".tile__name, .tile__caption, .jail__name, .jail__visiting")].filter((words) => {
    const range = document.createRange();
    range.selectNodeContents(words);
    return [...range.getClientRects()].some((line) =>
      line.left < box.left || line.right > box.right || line.top < box.top - 1 || line.bottom > box.bottom + 1 ||
      (strip && line.left < strip.right - 1 && line.right > strip.left + 1 && line.top < strip.bottom - 2 && line.bottom > strip.top + 2));
  }).map((words) => words.textContent);
})`;

async function savedGame(page: Devtools): Promise<GameState | null> {
  const raw = await page.evaluate<string | null>(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
  return raw ? (JSON.parse(raw).state as GameState) : null;
}

/** The home page on an iPhone 17, in a tab of its own: nothing may be behind its notch, or behind the line at the bottom (#237). */
async function checkNotch(): Promise<void> {
  const tab = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const page = await Devtools.connect(tab.webSocketDebuggerUrl, scratch);
  const ways = [
    { held: "upright", width: 393, height: 852, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
    { held: "sideways", width: 852, height: 393, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
  ];
  for (const { held, width, height, insets } of ways) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
    await page.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.send("Page.navigate", { url: `http://127.0.0.1:${PAGE_PORT}/` });
    await waitFor("the home page", () => page.evaluate<boolean>(`location.pathname === "/" && !!document.querySelector(".home__logo")`));
    const behind = await page.evaluate<string[]>(`[".home__logo", ".home__name", ".home__link", ".home__local", ".home__how", ".home .legal-links"].filter((part) => {
      const box = document.querySelector(part)?.getBoundingClientRect();
      return !box || box.top < ${insets.top} || box.left < ${insets.left} || box.right > document.documentElement.clientWidth - ${insets.right} || box.bottom > document.documentElement.clientHeight - ${insets.bottom};
    })`);
    if (behind.length > 0) problem(`On an iPhone held ${held}, ${behind.join(", ")} of the home page is missing, or behind the notch or the line at the bottom`);
  }
  await page.send("Page.close");
}

async function main(): Promise<void> {
  const log = (message: string): void => console.log(message);

  log("Building the game…");
  await buildGame(root, scratch);

  log("Starting the game…");
  await startGame(root, scratch, PAGE_PORT, options.admin ? { ADMIN_KEY } : {});

  log(`Starting Chrome (${findChrome()})…`);
  start(findChrome(), [
    "--headless", "--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--disable-gpu", "--disable-dev-shm-usage", "--window-size=1280,900",
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank",
  ], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  if (options.admin) return adminPages({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log, playMs: seconds * 1000 });
  const twoPhones = () => phoneOnline({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log, playMs: 25_000 });
  if (options.part === "online") return twoPhones();
  const targets = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
  const page = await Devtools.connect(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl, scratch);

  // Anything the page prints as an error, or throws, is a problem.
  page.listeners.push((method, params) => {
    if (method === "Runtime.exceptionThrown") problem(`Script error in the page: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      problem(`Console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    }
    if (method === "Log.entryAdded" && params.entry.level === "error") problem(`Browser error: ${params.entry.text} ${params.entry.url ?? ""}`);
    // The game asks in its own windows: the browser's question boxes stop the whole page (11.6).
    if (method === "Page.javascriptDialogOpening") {
      problem(`The page opened the browser's own box: "${params.message}"`);
      void page.send("Page.handleJavaScriptDialog", { accept: true });
    }
  });
  // Every live connection the page opens to the server: a game on one screen must open none (#223).
  let socketsOpened = 0;
  let socketsClosed = 0;
  page.listeners.push((method) => {
    if (method === "Network.webSocketCreated") socketsOpened++;
    if (method === "Network.webSocketClosed") socketsClosed++;
  });
  await Promise.all(["Runtime", "Log", "Page", "Network"].map((domain) => page.send(`${domain}.enable`)));
  await page.send(
    "Emulation.setDeviceMetricsOverride",
    options.tablet ? { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true } : options.phone ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
  );
  if (options.phone || options.tablet) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

  if (options.phone) await checkNotch();

  // Setup screen: the right number of players, then Start game.
  await page.send("Page.navigate", { url: `http://127.0.0.1:${PAGE_PORT}/local?seed=${encodeURIComponent(options.seed)}` });
  await waitFor("the setup screen", () => page.evaluate<boolean>(`!!document.querySelector(".setup__start")`));
  for (let i = 0; i < 6; i++) {
    const rows = await page.evaluate<number>(`document.querySelectorAll(".setup__remove").length`);
    if (rows >= playerCount) break;
    await page.evaluate(`document.querySelector(".setup__add")?.click()`);
    await sleep(100);
  }
  // With bots: everyone but the first seat is a computer player.
  if (options.bots) {
    const rows = await page.evaluate<number>(`document.querySelectorAll(".setup__kind").length`);
    for (let i = peopleCount; i < rows; i++) {
      await page.evaluate(`document.querySelectorAll(".setup__kind")[${i}]?.click()`);
      await sleep(100);
    }
    const kinds = await page.evaluate<boolean[]>(`[...document.querySelectorAll(".setup__kind")].map((b) => b.getAttribute("aria-pressed") === "true")`);
    if (kinds.slice(0, peopleCount).some(Boolean) || !kinds.slice(peopleCount).every(Boolean)) problem(`The setup page's seats are ${kinds.map((b) => (b ? "bot" : "person"))}, not ${peopleCount} people and then bots`);
  }
  // On a phone the setup page is a screen of its own (13.3): it never scrolls, nothing is cut off, and a tap on a piece offers the others.
  if (options.phone) {
    const fits = await page.evaluate<{ own: boolean; high: number; wide: number; h: number; w: number; cut: string[] }>(`(() => {
      const parts = [...document.querySelectorAll(".setup__title, .setup__rows, .setup__add, .themes, .setup__start, .setup__online")];
      const cut = parts.filter((el) => { const r = el.getBoundingClientRect(); return r.top < -1 || r.left < -1 || r.bottom > document.documentElement.clientHeight + 1 || r.right > document.documentElement.clientWidth + 1; });
      return { own: !!document.querySelector(".setup-phone") && !document.querySelector(".board"),
        high: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: document.documentElement.clientHeight, w: document.documentElement.clientWidth,
        cut: cut.map((el) => el.className) };
    })()`);
    if (!fits.own) problem("On the phone the setup page is still drawn in the board's middle");
    if (fits.high > fits.h + 1 || fits.wide > fits.w + 1) problem(`On the phone the setup page scrolls: it is ${fits.wide} × ${fits.high} on a ${fits.w} × ${fits.h} screen`);
    if (fits.cut.length > 0) problem(`On the phone the setup page cuts off: ${fits.cut.join(", ")}`);
    const last = `document.querySelectorAll(".setup__piece")[${playerCount - 1}]`;
    const before = await page.evaluate<string | null>(`${last}?.getAttribute("aria-label") ?? null`);
    await page.evaluate(`${last}?.click()`);
    await sleep(200);
    const offered = await page.evaluate<boolean>(`${last}?.getAttribute("aria-expanded") === "true" && document.querySelectorAll(".setup__colors").length === 1`);
    await page.evaluate(`document.querySelector(".setup__colors .swatch:not(:disabled):not(.swatch--selected)")?.click()`);
    await sleep(200);
    const after = await page.evaluate<string | null>(`${last}?.getAttribute("aria-label") ?? null`);
    const closed = await page.evaluate<boolean>(`!document.querySelector(".setup__colors")`);
    if (!offered || !closed || before === null || after === before) problem(`On the phone a tap on a piece doesn't offer the others (${before} → ${after})`);
  }
  // The setup page offers every finished theme.
  const offered = await page.evaluate<boolean>(`(() => { const theme = document.querySelector(".themes input[value=${options.theme}]"); theme?.click(); return !!theme; })()`);
  await sleep(100);
  await page.evaluate(`document.querySelector(".setup__start").click()`);
  await waitFor("the game to start", async () => (await savedGame(page)) !== null);
  // One still being made (UNFINISHED) can't be picked: the game that was just started goes on in it.
  if (!offered) {
    if (OFFERED_THEMES.some((theme) => theme.id === options.theme)) problem(`The setup page doesn't offer the ${options.theme} theme`);
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => { const saved = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); saved.state.settings.themeId = ${JSON.stringify(options.theme)}; localStorage.setItem(${JSON.stringify(SAVE_KEY)}, JSON.stringify(saved)); })()`,
    });
    await page.send("Page.reload");
    await waitFor("the game in its theme", () => page.evaluate<boolean>(`document.documentElement.dataset.theme === "${options.phone ? "city" : options.theme}" && !!document.querySelector(".board")`));
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
  log(`Playing for ${seconds} s in the ${options.theme} theme${options.tablet ? " on a tablet, upright" : options.phone ? " on a phone" : ""}…`);
  // A phone shows every game in Model city, whichever theme the game has.
  const onPage = options.phone ? "city" : options.theme;
  const checkTheme = async (when: string): Promise<void> => {
    const saved = (await savedGame(page))?.settings.themeId;
    const shown = await page.evaluate<string | undefined>(`document.documentElement.dataset.theme`);
    if (saved !== options.theme || shown !== onPage) problem(`${when} the theme is ${saved} in the game and ${shown} on the page, not ${options.theme} and ${onPage}`);
    if (options.phone && !(await page.evaluate<boolean>(`!!document.querySelector(".game--phone")`))) problem(`${when} the page doesn't use the phone layout`);
    if (!options.phone) for (const name of await page.evaluate<string[]>(TILE_WORDS_CUT)) problem(`${when} "${name}" doesn't fit on its tile`);
  };
  await checkTheme("At the start");
  // With bots: the game has one person and the rest bots, each marked with the robot on its card.
  const markedBots = () => page.evaluate<number>(`[...document.querySelectorAll(".players .player .bot-mark, .phone-player .bot-mark")].filter((el) => el.getClientRects().length > 0).length`);
  if (options.bots) {
    const start = (await savedGame(page))!;
    const flags = start.players.map((p) => p.bot === true);
    if (flags.slice(0, peopleCount).some(Boolean) || !flags.slice(peopleCount).every(Boolean)) problem(`The game's players are ${flags.map((b) => (b ? "bot" : "person"))}, not ${peopleCount} people and then bots`);
    const marked = await markedBots();
    if (marked !== playerCount - peopleCount) problem(`${marked} robot marks on the player cards, expected ${playerCount - peopleCount}`);
  }

  const started = Date.now();
  let lastChange = Date.now();
  let lastCheck = 0;
  let reloaded = false;
  let stuckOwing = 0;
  /** After a reload on a bot's turn: the game must move on within 30 s. */
  let watchBots: { snapshot: string; since: number } | null = null;
  let state = (await savedGame(page))!;
  let lastSnapshot = JSON.stringify(state);
  const doing = new Map<string, number>();
  /** On a phone: the size it is played at now, and how often the game changed at each. */
  let size = PLAYED_AT[0]!;
  const sizeAt = (index: number): number => (index * seconds * 1000) / PLAYED_AT.length;
  const changes = new Map<SizeName, number>();

  // A phone stays at a size until the game has gone on there, however slow the computer; one that doesn't is found stuck below.
  while (Date.now() - started < seconds * 1000 || (options.phone && changes.size < PLAYED_AT.length)) {
    const next = PLAYED_AT.indexOf(size) + 1;
    if (options.phone && next < PLAYED_AT.length && changes.has(size) && Date.now() - started >= sizeAt(next)) {
      const before = (await savedGame(page))!;
      size = PLAYED_AT[next]!;
      await page.send("Emulation.setDeviceMetricsOverride", { ...SIZES[size], deviceScaleFactor: 2, mobile: true });
      await sleep(500);
      const after = (await savedGame(page))!;
      if (after.turn.number < before.turn.number) problem(`Turned to a ${size}, the game went back`);
      // What happens from here on counts for the new size.
      lastSnapshot = JSON.stringify(after);
    }
    const did = await page.evaluate<string>(PLAY_STEP);
    const kind = did.split(":")[0]!;
    doing.set(kind, (doing.get(kind) ?? 0) + 1);

    // Owing with nothing the buttons can fix: after a while, give up like a real player would.
    if (did.startsWith("BOT-TURN-BUTTONS")) problem(`A bot's turn shows buttons: ${did.slice(18)}`);
    if (did === "waiting" || did === "no action bar") stuckOwing++;
    else stuckOwing = 0;
    if (stuckOwing > 40 && (await page.evaluate<boolean>(GIVE_UP))) stuckOwing = 0;

    if (Date.now() - lastCheck > 1500) {
      lastCheck = Date.now();
      const saved = await savedGame(page);
      if (saved) {
        state = saved;
        for (const message of checkState(saved)) problem(`The saved game breaks a rule (turn ${saved.turn.number}): ${message}`);
        const snapshot = JSON.stringify(saved);
        if (snapshot !== lastSnapshot) {
          lastSnapshot = snapshot;
          lastChange = Date.now();
          changes.set(size, (changes.get(size) ?? 0) + 1);
        }
        if (saved.status === "finished") break;
        if (watchBots) {
          if (snapshot !== watchBots.snapshot) {
            watchBots = null;
            log("  reload: the bots went on playing");
          } else if (Date.now() - watchBots.since > 30000) {
            problem("After a reload on a bot's turn the bots did not go on playing");
            watchBots = null;
          }
        }

        // When nothing is moving, the money shown is the money the engine has.
        const first = await page.evaluate<{ idle: boolean; cards: Array<{ name: string; cash: string }> }>(PAGE_STATE);
        await sleep(700);
        const again = await page.evaluate<typeof first>(PAGE_STATE);
        if (first.idle && again.idle && JSON.stringify(first) === JSON.stringify(again) && JSON.stringify(await savedGame(page)) === snapshot) {
          for (const player of saved.players.filter((p) => !p.bankrupt)) {
            // On a phone the player this screen plays is "You" (with bots, the first seat).
            const card = again.cards.find((c) => c.name === player.name || (c.name === "You" && player.id === (options.bots && peopleCount === 1 ? "p1" : "")));
            const expected = formatMoney(player.cash - amountOwed(saved, player.id), saved);
            if (!card) problem(`${player.name} has no card on the page`);
            else if (card.cash.replace(/\s/g, "") !== expected) problem(`${player.name} shows ${card.cash} but the engine says ${expected} (turn ${saved.turn.number})`);
          }
        }
      }
      // (clientWidth and clientHeight: the screen. innerWidth and innerHeight grow with a page that is too wide for it.)
      // On a phone everything is on one screen: the page never scrolls (a sheet's inside may), and nothing is cut off.
      if (options.phone) {
        const seen = await page.evaluate<{ high: number; wide: number; h: number; w: number; off: string[] }>(`({
          high: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: document.documentElement.clientHeight, w: document.documentElement.clientWidth,
          off: [".phone-top", ".phone-players", ".board", ".phone-bar"].filter((part) => {
            const box = document.querySelector(part)?.getBoundingClientRect();
            return !box || box.top < -1 || box.left < -1 || box.bottom > document.documentElement.clientHeight + 1 || box.right > document.documentElement.clientWidth + 1;
          }),
        })`);
        if (seen.high > seen.h + 1 || seen.wide > seen.w + 1) problem(`On the ${size} the page scrolls: it is ${seen.wide} × ${seen.high} on a ${seen.w} × ${seen.h} screen (turn ${state.turn.number})`);
        if (seen.off.length > 0) problem(`On the ${size} ${seen.off.join(", ")} ${seen.off.length === 1 ? "is" : "are"} not wholly on the screen (turn ${state.turn.number})`);
      }
      if (options.tablet) for (const wrong of await page.evaluate<string[]>(TABLET_LAYOUT)) problem(`On the tablet ${reloaded ? "sideways" : "upright"}, ${wrong} (turn ${state.turn.number})`);
      if (Date.now() - lastChange > 40000) {
        problem(`The game is stuck: nothing changed for 40 s${options.phone ? ` on the ${size}` : ""} (turn ${state.turn.number}, ${state.turn.stage.type}; last action "${did}")`);
        await page.screenshot("stuck");
        break;
      }
      // Halfway: a reload must bring back the same game.
      if (!reloaded && Date.now() - started > (seconds * 1000) / 2) {
        reloaded = true;
        // Bots move by themselves, so the page notes both moments itself: the saved game as it leaves, and as the game shows again.
        const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: RELOADED_GAME });
        await page.evaluate(`addEventListener("pagehide", () => sessionStorage.setItem("check.before", localStorage.getItem(${JSON.stringify(SAVE_KEY)}) ?? ""))`);
        // The tablet is turned as well: the same game, sideways.
        if (options.tablet) await page.send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true });
        await page.send("Page.reload");
        await waitFor("the page after a reload", () => page.evaluate<boolean>(`!!document.querySelector(".players, .phone-players") && sessionStorage.getItem("check.after") !== null`));
        await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
        const [before, after] = await page.evaluate<[string, string]>(`["check.before", "check.after"].map((key) => sessionStorage.getItem(key))`);
        if (!before || before !== after) problem("After a reload the saved game is not the same game");
        else log("  reload: same game came back");
        await checkTheme("After a reload");
        lastChange = Date.now();
        if (options.bots) {
          const marked = await markedBots();
          if (marked !== playerCount - peopleCount) problem(`After a reload ${marked} robot marks on the player cards, expected ${playerCount - peopleCount}`);
          // The bots carry on by themselves when it is a bot's turn (or an auction is open).
          const saved = (await savedGame(page))!;
          const turn = saved.players[saved.currentPlayerIndex]!;
          if (turn.bot || saved.turn.stage.type === "auction") watchBots = { snapshot: JSON.stringify(saved), since: Date.now() };
        }
      }
    }
    await sleep(120);
  }

  const final = (await savedGame(page)) ?? state;
  await page.screenshot("end");
  log(`  played ${final.turn.number} turns; ${[...doing].map(([k, n]) => `${k} ${n}`).join(", ")}`);
  if (options.phone) {
    const often = PLAYED_AT.map((name) => `${name} ${changes.get(name) ?? 0}`).join(", ");
    if (PLAYED_AT.every((name) => changes.has(name))) log(`  the game went on at every size: ${often}`);
    // A game that was over before the last size has nothing more to show.
    else if (final.status === "playing") problem(`The game did not go on at every size: ${often}`);
    else log(`  the game was over before every size had its turn: ${often}`);
  }
  if (options.bots && final.status === "playing" && !final.players.some((p) => p.bot && (p.position !== 0 || p.cash !== final.settings.startingCash))) {
    problem("The bots never played: none of them moved or spent anything");
  }
  // Bots take a person's time over each move, so a game with them has fewer turns in the same time.
  const fewest = Math.max(1, Math.round((options.bots ? 3 : 5) * Math.min(1, seconds / 60)));
  if (final.turn.number < fewest && final.status === "playing") problem(`Only ${final.turn.number} turns in ${seconds} s: the game is too slow or not moving`);
  if (final.status === "finished") {
    const shown = await page.evaluate<boolean>(`/winner|results|won/i.test(document.body.innerText)`);
    if (!shown) problem("The game finished but the page doesn't say who won");
  }
  // The whole game on one screen, reloads included, opened no connection to the server (#223).
  if (socketsOpened > 0) problem(`The game on one screen opened ${socketsOpened} connection(s) to the server; it needs none`);
  // Going on to the home page, inside the page, connects as before; coming back to the game closes it again.
  const goTo = (path: string) => page.evaluate(`(() => { history.pushState(null, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate")); })()`);
  await goTo("/");
  await waitFor("the home page to connect to the server", () => page.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`), 20_000).catch((error: Error) => problem(error.message));
  if (socketsOpened !== 1) problem(`Going from the game on one screen to the home page opened ${socketsOpened} connection(s), expected 1`);
  await goTo("/local");
  await waitFor("the connection to close on leaving the online pages", async () => socketsClosed >= 1, 10_000).catch((error: Error) => problem(error.message));
  log("  one screen: no connection; home page: one; back to the game: closed");
  // Leaves the game too: bots play on in an open tab, and save over the games the next parts put there.
  await page.send("Page.navigate", { url: "about:blank" });
  await waitFor("the page to leave the game", () => page.evaluate<boolean>(`location.href === "about:blank"`));
  page.close();

  // The game above seldom has a winner: the results are looked at in one that does.
  await gameEnd({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, screen: options.tablet ? { width: 768, height: 1024, mobile: true } : options.phone ? { width: 390, height: 844, mobile: true } : { width: 1280, height: 900, mobile: false }, problem, log });

  // Every window on a tablet, a finger's taps, and two tablets online (13.6).
  if (options.tablet) await tablets({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log });

  // Every page outside a game on a phone, and the way from the home page to the results (13.3).
  if (options.phone && !options.bots) {
    await phonePages({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log });
  }

  // Every window of a game on a phone, looked at as a thumb needs and used (13.2).
  if (options.phone && !options.bots) {
    await phoneWindows({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log });
    // Pinch, drag, double-tap, long press and the row of players, with real touch events (13.5).
    await phoneGestures({ debugPort: DEBUG_PORT, site: `http://127.0.0.1:${PAGE_PORT}`, scratch, problem, log });
  }

  // The same phone, online: one page makes a room, a second joins by the invite link, they play (13.1).
  if (options.phone && !options.bots && options.part === "all") await twoPhones();
}

function cleanUp(): void {
  stopAll();
  if (!options.keep) rmSync(scratch, { recursive: true, force: true });
}

try {
  await main();
} catch (error) {
  problem(`The check could not run: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  cleanUp();
}

if (problems.length > 0) {
  console.log(`\nProblems (${problems.length}):`);
  for (const message of problems) console.log(`  ✗ ${message}`);
  if (options.keep) console.log(`\nFiles kept in ${scratch}`);
  console.log("\nBrowser check: FAILED");
  process.exit(1);
}
console.log("\nBrowser check: all passed");
