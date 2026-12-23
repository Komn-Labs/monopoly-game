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
 *   --phone         play on a phone held upright (390 × 844, a touch screen): the
 *                   phone layout, always in Model city, with tap to roll and sheets (8.4)
 *   --people <n>    with --bots: how many seats are people (default 1; with more, they share the screen)
 *   --bots          one person against bots: seats after the people are computer players. Also fails if
 *                   a bot's turn shows buttons, a bot has no robot mark, the bots don't play, or
 *                   they don't carry on after a reload (12.5)
 *   --keep          leave the screenshots and files in the scratch folder
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_THEME, THEMES, amountOwed, isThemeId, type GameState } from "../shared/src/index.js";
import { checkState } from "../shared/src/testing/gameCheck.js";

const { values: options } = parseArgs({
  options: {
    seconds: { type: "string", default: "90" },
    seed: { type: "string", default: "browser-check" },
    players: { type: "string", default: "3" },
    theme: { type: "string", default: DEFAULT_THEME },
    phone: { type: "boolean", default: false },
    bots: { type: "boolean", default: false },
    people: { type: "string", default: "1" },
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

if (!isThemeId(options.theme)) {
  console.error(`--theme must be one of ${THEMES.map((t) => t.id).join(", ")}`);
  process.exit(2);
}

const root = resolve(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "browser-check-"));
const SERVER_PORT = 3101;
const PAGE_PORT = 5175;
const DEBUG_PORT = 9333;
const SAVE_KEY = "boardGame.localGame";

const children: ChildProcess[] = [];
const problems: string[] = [];
const problem = (message: string): void => {
  if (!problems.includes(message)) problems.push(message);
};
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`${command} ${args.join(" ")} failed:\n${output.slice(-1500)}`))));
  });
}

function start(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): ChildProcess {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: "ignore", detached: true });
  children.push(child);
  return child;
}

async function waitFor(what: string, test: () => Promise<boolean>, ms = 30000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await test()) return;
    } catch {
      // not ready yet
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const reachable = (url: string) => async (): Promise<boolean> => (await fetch(url)).ok;

function findChrome(): string {
  const candidates = [process.env.CHROME_PATH, "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter((d) => d.startsWith("chromium")).sort().reverse()) {
      const inner = join(cache, dir);
      for (const sub of readdirSync(inner)) {
        candidates.push(join(inner, sub, "chrome-headless-shell"), join(inner, sub, "chrome"));
      }
    }
  }
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) throw new Error("No Chrome or Chromium found: set CHROME_PATH");
  return found;
}

/** A small DevTools-protocol client (Node's own WebSocket; no extra packages). */
class Devtools {
  private nextId = 1;
  private readonly waiting = new Map<number, (result: { result?: any; error?: { message: string } }) => void>();
  readonly listeners: Array<(method: string, params: any) => void> = [];

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== undefined) this.waiting.get(message.id)?.(message);
      else for (const listener of this.listeners) listener(message.method, message.params);
    });
  }

  static async connect(url: string): Promise<Devtools> {
    const socket = new WebSocket(url);
    await new Promise<void>((done, fail) => {
      socket.addEventListener("open", () => done());
      socket.addEventListener("error", () => fail(new Error("Could not connect to Chrome")));
    });
    return new Devtools(socket);
  }

  send(method: string, params: object = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((done, fail) => {
      this.waiting.set(id, (message) => (message.error ? fail(new Error(`${method}: ${message.error.message}`)) : done(message.result)));
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Runs a function in the page and returns its (JSON) result. */
  async evaluate<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(`In the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value as T;
  }

  async screenshot(name: string): Promise<void> {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(scratch, `${name}.png`), Buffer.from(data, "base64"));
  }

  close(): void {
    this.socket.close();
  }
}

/**
 * Runs in the page: does one thing a player would do, and says what it did.
 * It never presses anything that gives up (bankruptcy) unless the player has
 * been stuck owing money for a long time, as the game checker's players do.
 */
const PLAY_STEP = `(() => {
  const usable = (b) => b && !b.disabled && b.getAttribute("aria-disabled") !== "true" && b.offsetParent !== null;
  const click = (b, what) => { b.click(); return what; };
  const text = (el) => (el.textContent || "").replace(/\\s+/g, " ").trim();
  // On a computer player's turn the screen shows no buttons for it (its offers and the auction aside).
  const turnCard = document.querySelector(".player--current, .phone-player--current");
  if (turnCard && turnCard.querySelector(".bot-mark") && !document.querySelector(".dialog-backdrop")) {
    const shown = [...document.querySelectorAll(".action-bar button, .dice--tap")].filter((b) => usable(b) && !b.classList.contains("link-button"));
    if (shown.length > 0) return "BOT-TURN-BUTTONS: " + shown.map(text).join(" | ");
    return "bot's turn";
  }
  const dialog = document.querySelector(".dialog-backdrop");
  if (dialog) {
    // An auction closes by itself; leave it alone.
    if (dialog.querySelector("[aria-labelledby~='auction-title']")) return "auction";
    // Buy; failing that, the other choice (decline). A drawn card has no button: it closes by itself.
    const buttons = [...dialog.querySelectorAll("button")].filter(usable);
    const choice = buttons.find((b) => b.classList.contains("roll-button")) || buttons[0];
    if (choice) return click(choice, "dialog: " + text(choice));
    return "dialog open";
  }
  // On a phone a tap on the dice rolls them, as a player there would.
  const dice = document.querySelector(".dice--tap");
  if (dice) return click(dice, "tap: dice");
  const bar = document.querySelector(".action-bar");
  if (!bar) return "no action bar";
  const buttons = [...bar.querySelectorAll("button")].filter((b) => usable(b) && !b.classList.contains("link-button"));
  const main = buttons.find((b) => b.classList.contains("roll-button")) || buttons[0];
  if (main) return click(main, "bar: " + text(main));
  return "waiting";
})()`;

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

const PAGE_STATE = `(() => ({
  // Events still play while the action bar says it is busy (on a phone nothing shows it).
  idle: !document.querySelector(".action-bar[data-busy], .action-bar .roll-button[disabled]") && !document.querySelector(".dialog-backdrop"),
  // Beside the board on a computer; along the top on a phone.
  cards: [...document.querySelectorAll(".players .player, .phone-player")].map((el) => ({
    name: el.querySelector(".player__name, .phone-player__name")?.textContent ?? "",
    cash: [...(el.querySelector(".player__cash, .phone-player__cash")?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim(),
  })),
}))()`;

function money(amount: number): string {
  const digits = Math.abs(amount).toLocaleString("en-US");
  return amount < 0 ? `−$${digits}` : `$${digits}`;
}

async function savedGame(page: Devtools): Promise<GameState | null> {
  const raw = await page.evaluate<string | null>(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
  return raw ? (JSON.parse(raw).state as GameState) : null;
}

async function main(): Promise<void> {
  const log = (message: string): void => console.log(message);

  log("Building the page…");
  const dist = join(scratch, "dist");
  await run("npx", ["vite", "build", "--outDir", dist, "--emptyOutDir"], join(root, "client"));

  log("Starting the server and the page…");
  start("npx", ["tsx", "server/src/index.ts"], root, { PORT: String(SERVER_PORT) });
  await waitFor("the server", reachable(`http://127.0.0.1:${SERVER_PORT}/health`));
  start("npx", ["vite", "preview", "--outDir", dist, "--port", String(PAGE_PORT), "--strictPort", "--host", "127.0.0.1"], join(root, "client"), {
    GAME_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}`,
  });
  await waitFor("the page", reachable(`http://127.0.0.1:${PAGE_PORT}/`));

  log(`Starting Chrome (${findChrome()})…`);
  start(findChrome(), [
    "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--window-size=1280,900",
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank",
  ], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  const targets = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()) as Array<{ type: string; webSocketDebuggerUrl: string }>;
  const page = await Devtools.connect(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);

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
  await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
  await page.send(
    "Emulation.setDeviceMetricsOverride",
    options.phone ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
  );
  if (options.phone) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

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
      const cut = parts.filter((el) => { const r = el.getBoundingClientRect(); return r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1; });
      return { own: !!document.querySelector(".setup-phone") && !document.querySelector(".board"),
        high: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: innerHeight, w: innerWidth,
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
  // The setup page offers every theme (only Model city for now).
  await page.evaluate(`document.querySelector(".themes input[value=${options.theme}]")?.click()`);
  await sleep(100);
  await page.evaluate(`document.querySelector(".setup__start").click()`);
  await waitFor("the game to start", async () => (await savedGame(page)) !== null);
  log(`Playing for ${seconds} s in the ${options.theme} theme${options.phone ? " on a phone" : ""}…`);
  // A phone shows every game in Model city, whichever theme the game has.
  const onPage = options.phone ? "city" : options.theme;
  const checkTheme = async (when: string): Promise<void> => {
    const saved = (await savedGame(page))?.settings.themeId;
    const shown = await page.evaluate<string | undefined>(`document.documentElement.dataset.theme`);
    if (saved !== options.theme || shown !== onPage) problem(`${when} the theme is ${saved} in the game and ${shown} on the page, not ${options.theme} and ${onPage}`);
    if (options.phone && !(await page.evaluate<boolean>(`!!document.querySelector(".game--phone")`))) problem(`${when} the page doesn't use the phone layout`);
  };
  await checkTheme("At the start");
  // With bots: the game has one person and the rest bots, each marked with the robot on its card.
  const markedBots = () => page.evaluate<number>(`document.querySelectorAll(".players .player .bot-mark, .phone-player .bot-mark").length`);
  if (options.bots) {
    const start = (await savedGame(page))!;
    const flags = start.players.map((p) => p.bot === true);
    if (flags.slice(0, peopleCount).some(Boolean) || !flags.slice(peopleCount).every(Boolean)) problem(`The game's players are ${flags.map((b) => (b ? "bot" : "person"))}, not ${peopleCount} people and then bots`);
    const marked = await markedBots();
    if (marked !== playerCount - peopleCount) problem(`${marked} robot marks on the player cards, expected ${playerCount - peopleCount}`);
  }

  const started = Date.now();
  let lastChange = Date.now();
  let lastSnapshot = "";
  let lastCheck = 0;
  let reloaded = false;
  let stuckOwing = 0;
  /** After a reload on a bot's turn: the game must move on within 30 s. */
  let watchBots: { snapshot: string; since: number } | null = null;
  let state = (await savedGame(page))!;
  const doing = new Map<string, number>();

  while (Date.now() - started < seconds * 1000) {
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
            const expected = money(player.cash - amountOwed(saved, player.id));
            if (!card) problem(`${player.name} has no card on the page`);
            else if (card.cash.replace(/\s/g, "") !== expected) problem(`${player.name} shows ${card.cash} but the engine says ${expected} (turn ${saved.turn.number})`);
          }
        }
      }
      // On a phone everything is on one screen: the page never scrolls (a sheet's inside may), and nothing is cut off.
      if (options.phone) {
        const size = await page.evaluate<{ high: number; wide: number; h: number; w: number; off: string[] }>(`({
          high: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: innerHeight, w: innerWidth,
          off: [".phone-top", ".phone-players", ".board", ".phone-bar"].filter((part) => {
            const box = document.querySelector(part)?.getBoundingClientRect();
            return !box || box.top < -1 || box.left < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1;
          }),
        })`);
        if (size.high > size.h + 1 || size.wide > size.w + 1) problem(`On the phone the page scrolls: it is ${size.wide} × ${size.high} on a ${size.w} × ${size.h} screen (turn ${state.turn.number})`);
        if (size.off.length > 0) problem(`On the phone ${size.off.join(", ")} ${size.off.length === 1 ? "is" : "are"} not wholly on the screen (turn ${state.turn.number})`);
      }
      if (Date.now() - lastChange > 40000) {
        problem(`The game is stuck: nothing changed for 40 s (turn ${state.turn.number}, ${state.turn.stage.type}; last action "${did}")`);
        await page.screenshot("stuck");
        break;
      }
      // Halfway: a reload must bring back the same game.
      if (!reloaded && Date.now() - started > (seconds * 1000) / 2) {
        reloaded = true;
        const before = JSON.stringify(await savedGame(page));
        await page.send("Page.reload");
        await waitFor("the page after a reload", () => page.evaluate<boolean>(`!!document.querySelector(".players, .phone-players")`));
        const after = JSON.stringify(await savedGame(page));
        if (before !== after) problem("After a reload the saved game is not the same game");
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
  if (options.bots && final.status === "playing" && !final.players.some((p) => p.bot && (p.position !== 0 || p.cash !== final.settings.startingCash))) {
    problem("The bots never played: none of them moved or spent anything");
  }
  // Bots take a person's time over each move, so a game with them has fewer turns in the same time.
  const fewest = options.bots ? 3 : 5;
  if (final.turn.number < fewest && final.status === "playing") problem(`Only ${final.turn.number} turns in ${seconds} s: the game is too slow or not moving`);
  if (final.status === "finished") {
    const shown = await page.evaluate<boolean>(`/winner|results|won/i.test(document.body.innerText)`);
    if (!shown) problem("The game finished but the page doesn't say who won");
  }
  page.close();
}

function cleanUp(): void {
  // Each child leads its own process group, so npx's own children go too.
  for (const child of children) {
    try {
      process.kill(-child.pid!, "SIGKILL");
    } catch {
      // already gone
    }
  }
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
