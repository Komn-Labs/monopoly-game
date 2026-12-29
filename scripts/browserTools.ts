/**
 * What the checks on the running game (check-browser.ts, check-online.ts,
 * check-worker.ts) share: starting and stopping processes, the game itself, waiting for them, finding Chrome, and a small
 * DevTools-protocol client.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const children: ChildProcess[] = [];

/** Stops every process `start` began (each leads its own process group, so npx's own children go too). */
export function stopAll(): void {
  children.forEach(stop);
}

export function stop(child: ChildProcess): void {
  try {
    process.kill(-child.pid!, "SIGKILL");
  } catch {
    // already gone
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`${command} ${args.join(" ")} failed:\n${output.slice(-1500)}`))));
  });
}

export function start(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): ChildProcess {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: "ignore", detached: true });
  children.push(child);
  return child;
}

export async function waitFor(what: string, test: () => Promise<boolean>, ms = 30000): Promise<void> {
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

export const reachable = (url: string) => async (): Promise<boolean> => (await fetch(url)).ok;

/** Builds the page and the server into `folder`, as they are built to go live. */
export async function buildGame(root: string, folder: string): Promise<void> {
  await Promise.all([
    run("npx", ["vite", "build", "--outDir", join(folder, "page"), "--emptyOutDir"], join(root, "client")),
    run("npx", ["tsup", "--out-dir", join(folder, "server")], join(root, "server")),
  ]);
}

const stateFolder = (folder: string): string => join(folder, "state");
/** Deletes what the stopped game has in storage. */
export const forgetSaved = (folder: string): void => rmSync(stateFolder(folder), { recursive: true });

/**
 * Runs the game `buildGame` built, page and server at one address, in
 * Cloudflare's own runtime (workerd) on this computer. Nothing is sent to
 * Cloudflare. Stopped and started again, only what it saved is left, as after a
 * deployment; `forgetSaved` in between takes that away too. `vars`: more of
 * the Worker's settings (worker.ts, `Env`).
 */
export async function startGame(root: string, folder: string, port: number, vars: Record<string, string> = {}): Promise<ChildProcess> {
  const args = [
    "wrangler", "dev", join(folder, "server", "worker.js"), "--config", join(root, "wrangler.jsonc"), "--assets", join(folder, "page"),
    "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(port + 1000), "--persist-to", stateFolder(folder),
    ...Object.entries({ MOVE_KEY: "only-for-the-checks-on-this-computer", ...vars }).flatMap(([name, value]) => ["--var", `${name}:${value}`]),
  ];
  const game = start("npx", args, root, { CI: "1", WRANGLER_SEND_METRICS: "false" });
  // Any answer will do: a server that refuses to run says so here too.
  await waitFor("the game", async () => (await fetch(`http://127.0.0.1:${port}/health`)).status > 0);
  return game;
}

export function findChrome(): string {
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

const ANSWER_MS = 60_000;

/** A small DevTools-protocol client (Node's own WebSocket; no extra packages). */
export class Devtools {
  private nextId = 1;
  private readonly waiting = new Map<number, (result: { result?: any; error?: { message: string } }) => void>();
  readonly listeners: Array<(method: string, params: any) => void> = [];

  private constructor(
    private readonly socket: WebSocket,
    /** Where `screenshot` saves its pictures. */
    private readonly shots: string,
  ) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== undefined) this.waiting.get(message.id)?.(message);
      else for (const listener of this.listeners) listener(message.method, message.params);
    });
  }

  static async connect(url: string, shots: string): Promise<Devtools> {
    const socket = new WebSocket(url);
    await new Promise<void>((done, fail) => {
      socket.addEventListener("open", () => done());
      socket.addEventListener("error", () => fail(new Error("Could not connect to Chrome")));
    });
    return new Devtools(socket, shots);
  }

  send(method: string, params: object = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((done, fail) => {
      // A tab that died (the computer ran out of memory, say) never answers: said, not waited for without end.
      const limit = setTimeout(() => fail(new Error(`${method}: Chrome didn't answer for ${ANSWER_MS / 1000} s`)), ANSWER_MS);
      limit.unref();
      this.waiting.set(id, (message) => {
        clearTimeout(limit);
        this.waiting.delete(id);
        if (message.error) fail(new Error(`${method}: ${message.error.message}`));
        else done(message.result);
      });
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
    writeFileSync(join(this.shots, `${name}.png`), Buffer.from(data, "base64"));
  }

  close(): void {
    this.socket.close();
  }
}

/** The name box of the home page (client/src/screens/HomeScreen.tsx). */
export const HOME_NAME = ".home__name input";
/** The invite page (`/room/CODE`): its name box, and Just watch, which can be pressed once the page has connected. */
export const INVITE_NAME = ".home__invited ~ form .home__name input";
export const INVITE_WATCH = ".home__invited ~ form .home__watch";
/** What shows that a part of the home page is open. */
const HOME_PARTS = { create: ".home__create", code: ".home__code", rooms: ".home__rooms", how: ".home__steps" } as const;

/** Opens a part of the home page with its own button, as a player would. */
export async function openHomePart(page: Devtools, part: keyof typeof HOME_PARTS): Promise<void> {
  await waitFor(`"${part}" on the home page`, () =>
    page.evaluate<boolean>(`(() => {
      document.querySelector('.home [data-opens="${part}"]')?.click();
      return !!document.querySelector("${HOME_PARTS[part]}");
    })()`));
}

/** Makes a room on the home page, for as many players as told and for friends or anyone. The terms may come next. */
export async function createRoom(page: Devtools, { players = 4, anyone = false } = {}): Promise<void> {
  await openHomePart(page, "create");
  await page.evaluate(`[...document.querySelectorAll(".home .segments button")].filter((el) => ["${players}", "${anyone ? "Anyone" : "Friends"}"].includes(el.textContent)).forEach((el) => el.click())`);
  await waitFor("Create Room", () => page.evaluate<boolean>(`(() => { const button = document.querySelector(".home__create:enabled"); button?.click(); return !!button; })()`));
}

/** Presses the one button of the window before a player's first online game (client/src/screens/TermsDialog.tsx), which must be open. */
export async function agree(page: Devtools): Promise<void> {
  await waitFor("Agree and play", () =>
    page.evaluate<boolean>(`(() => {
      const button = [...document.querySelectorAll(".terms button")].find((el) => el.textContent.trim() === "Agree and play");
      button?.click();
      return !!button;
    })()`));
}

/**
 * Runs in the page: does one thing a player would do, and says what it did.
 * It never presses anything that gives up (bankruptcy) unless the player has
 * been stuck owing money for a long time, as the game checker's players do.
 */
export const PLAY_STEP = `(() => {
  const usable = (b) => b && !b.disabled && b.getAttribute("aria-disabled") !== "true" && b.offsetParent !== null;
  const click = (b, what) => { b.click(); return what; };
  const text = (el) => (el.textContent || "").replace(/\\s+/g, " ").trim();
  // "While you were away" is read and closed first: nothing goes on under it (13.4).
  const read = document.querySelector(".away__go");
  if (usable(read)) return click(read, "sheet: " + text(read));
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
