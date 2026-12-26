/**
 * The end of a game (13.5's review): part of every `npm run check:browser`. The game the check plays rarely reaches a winner, and
 * a mistake that crashed the page at that moment, on every device, once got past it. From a game made for it, the last player
 * but one gives up: the results must show, "Look at the board" must show the board, and the results must come back.
 */
import { Devtools, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS } from "./phoneScenarios.js";

export interface GameEndContext {
  debugPort: number;
  site: string;
  scratch: string;
  /** The screen the check plays on. */
  screen: { width: number; height: number; mobile: boolean };
  problem: (message: string) => void;
  log: (message: string) => void;
}

const press = (selector: string, text = "") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getClientRects().length > 0 && el.textContent.includes(${JSON.stringify(text)}) && !el.disabled);
  found?.click();
  return !!found;
})()`;

export async function gameEnd({ debugPort, site, scratch, screen, problem, log }: GameEndContext): Promise<void> {
  const target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
  const page = await Devtools.connect(target.webSocketDebuggerUrl, scratch);
  page.listeners.push((method, params) => {
    if (method === "Runtime.exceptionThrown") problem(`The end of a game: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`The end of a game: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  });
  const there = (selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);
  /** Waits for a step; if it never comes, says what the page shows instead. */
  const step = async (what: string, done: () => Promise<boolean>): Promise<boolean> => {
    if (await waitFor(what, done, 10_000).then(() => true, () => false)) return true;
    problem(`The end of a game: ${what} never came. The page says: "${await page.evaluate<string>(`document.body.innerText.replace(/\\s+/g, " ").slice(0, 160)`)}"`);
    return false;
  };
  try {
    await Promise.all(["Runtime", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await page.send("Emulation.setDeviceMetricsOverride", { ...screen, deviceScaleFactor: 1 });
    if (screen.mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.send("Page.bringToFront");
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.protocol.startsWith("http") && !sessionStorage.getItem("scenario")) { sessionStorage.setItem("scenario", "1"); localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS.last())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")}); }`,
    });
    await page.send("Page.navigate", { url: `${site}/local?seed=scenario` });
    if (!(await step("the game", () => there(".bankrupt-link, .phone-top [aria-label=Menu]")))) return;
    await sleep(400);
    if (!(await there(".bankrupt-link"))) await page.evaluate(press(".phone-top [aria-label=Menu]"));
    if (!(await step("the bankruptcy question", async () => (await there(".question")) || (await page.evaluate(press(".bankrupt-link"))) === "never"))) return;
    await page.evaluate(press(".question__go"));
    if (!(await step("the results", () => there(".results")))) return;
    if (!(await step("the button to look at the board", () => page.evaluate<boolean>(press(".results__button", "Look at the board"))))) return;
    if (!(await step("the board after the results", async () => (await there(".board")) && !(await there(".results"))))) return;
    if (!(await step("the button back to the results", () => page.evaluate<boolean>(press(".action-bar button", "Show results"))))) return;
    if (!(await step("the results again", () => there(".results")))) return;
    log("  the end of a game: results, the board, and the results again");
  } finally {
    page.close();
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
  }
}
