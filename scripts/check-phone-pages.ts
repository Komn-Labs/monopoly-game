/**
 * The pages outside a game on a phone (13.3): part of `npm run check:browser -- --phone`. At the three phone sizes it looks
 * at the home page (a new room, a code, public rooms, no internet), a room that isn't there, the loading page, the setup page
 * with six players and the results of a long game: every button 44 × 44 px or more, nothing cut off at the side, and what each
 * page is for on the screen without scrolling. Then it goes the whole way as a player would: home page, setup, a game, results.
 */
import { Devtools, PLAY_STEP, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS } from "./phoneScenarios.js";
import { SIZE_NAMES, auditSizes, resize, type SizeName } from "./phoneTools.js";

export interface PhonePagesContext {
  debugPort: number;
  site: string;
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
}

const FIND = (selector: string, text: string) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" && el.textContent.includes(${JSON.stringify(text)}))`;
const press = (selector: string, text = "") => `(() => { const el = ${FIND(selector, text)}; if (!el || el.disabled) return false; el.click(); return true; })()`;
const typeInto = (selector: string, text: string) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;
/** Whether the whole of a button can be seen and hit where it stands, with nothing scrolled. */
const inSight = (selector: string, text: string) => `(() => {
  const el = ${FIND(selector, text)};
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const hits = (x, y) => el.contains(document.elementFromPoint(x, y));
  const middle = r.left + r.width / 2;
  return r.top >= 0 && r.bottom <= innerHeight && hits(middle, r.top + 4) && hits(middle, r.bottom - 4);
})()`;

export async function phonePages(ctx: PhonePagesContext): Promise<void> {
  const { problem, log, site } = ctx;
  const tabs = new Map<Devtools, string>();

  /** `before` runs in the page before the game's own code. */
  async function open(what: string, url: string, before = ""): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.set(page, target.id);
    page.listeners.push((method, params) => {
      if (method === "Runtime.exceptionThrown") problem(`${what}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`${what}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    });
    await Promise.all(["Runtime", "Page", "Network"].map((domain) => page.send(`${domain}.enable`)));
    await resize(page, "phone");
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.send("Page.bringToFront");
    if (before) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.protocol.startsWith("http")) { ${before} }` });
    await page.send("Page.navigate", { url: site + url });
    return page;
  }
  const shut = async (page: Devtools) => {
    page.close();
    await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${tabs.get(page)}`).catch(() => undefined);
    tabs.delete(page);
  };
  const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);
  const home = async (page: Devtools) => waitFor("the home page", () => page.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`), 20_000);
  /** Each of these can be used at once, at every size: nothing has to be scrolled to. */
  const sees = async (page: Devtools, what: string, wanted: ReadonlyArray<readonly [selector: string, text: string]>, sizes: readonly SizeName[] = SIZE_NAMES) => {
    for (const size of sizes) {
      await resize(page, size);
      await sleep(350);
      for (const [selector, text] of wanted) if (!(await page.evaluate<boolean>(inSight(selector, text)))) problem(`${what}, ${size}: "${text}" can't be reached without scrolling`);
    }
    await resize(page, "phone");
    await sleep(200);
  };
  const still = async (page: Devtools, what: string) => {
    for (const size of SIZE_NAMES) {
      await resize(page, size);
      await sleep(350);
      const [high, room] = await page.evaluate<[number, number]>(`[document.documentElement.scrollHeight, innerHeight]`);
      if (high > room + 1) problem(`${what}, ${size}: the page scrolls (${high} px on ${room})`);
    }
    await resize(page, "phone");
  };
  const accept = async (page: Devtools) => {
    await waitFor("the terms, or no more home page", async () => (await there(page, ".terms")) || !(await there(page, ".home__dialog")), 10_000);
    if (!(await there(page, ".terms"))) return;
    await page.evaluate(`document.querySelector(".terms__agree input").click()`);
    await waitFor("Accept and play", () => page.evaluate<boolean>(press(".terms button", "Accept and play")));
  };

  try {
    // ---- The home page, and a public room on its list ----
    const page = await open("The home page", "/");
    await home(page);
    await auditSizes(page, "The home page", "phone", problem);
    await sees(page, "The home page", [[".home__play", "Play"], [".front__way button", "Create a room"], [".front__corner", "Play on one screen"]]);
    await page.evaluate(press(".segments button", "I have a code"));
    await auditSizes(page, "The home page with a code", "phone", problem);
    await sees(page, "The home page with a code", [[".front__way button", "Join"]]);
    // The keyboard is up: the name being typed stays in sight.
    await page.evaluate(`document.querySelector(".home__start input").focus()`);
    for (const [size, name] of [[{ width: 360, height: 330 }, "upright"], [{ width: 390, height: 430 }, "upright, larger"], [{ width: 844, height: 200 }, "sideways"]] as const) {
      await resize(page, size);
      await sleep(350);
      const box = await page.evaluate<{ top: number; bottom: number; high: number }>(`(() => { const r = document.activeElement.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, high: innerHeight }; })()`);
      if (box.top < 0 || box.bottom > box.high) problem(`The home page with the keyboard up, ${name}: the name being typed is out of sight (${Math.round(box.top)} to ${Math.round(box.bottom)} of ${box.high})`);
      const covered = await page.evaluate<boolean>(`(() => { const [a, b] = [".home__title h1", ".front__corner"].map((part) => { const words = document.createRange(); words.selectNodeContents(document.querySelector(part)); return words.getBoundingClientRect(); }); return a.height > 0 && b.height > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; })()`);
      if (covered) problem(`The home page with the keyboard up, ${name}: "Play on one screen" lies over the game's name`);
    }
    await resize(page, "phone");

    const host = await open("A public room's host", "/");
    await home(host);
    await host.evaluate(typeInto(".home__start input", "Maximilian Long Nm"));
    await host.evaluate(press(".segments button", "Anyone"));
    await host.evaluate(press(".front__way button", "Create a room"));
    await accept(host);
    await waitFor("the public room", () => there(host, ".room .room-code"));
    await page.send("Page.bringToFront");
    await waitFor("the public room on the list", () => there(page, ".home__room"), 20_000);
    await auditSizes(page, "The home page with a public room", "phone", problem);
    await shut(host);

    // ---- No internet ----
    await page.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    if (await waitFor("the offline note", () => there(page, ".connectivity-note--offline"), 8000).then(() => true, () => false)) {
      await auditSizes(page, "The home page with no internet", "phone", problem);
      await sees(page, "The home page with no internet", [[".front__corner", "Play on one screen"]]);
    } else problem("With no internet the home page doesn't say so");
    await shut(page);
    log("  phone pages: the home page fits, with a code, a public room, the keyboard and no internet");

    // ---- A room that isn't there ----
    const lost = await open("Room not found", "/room/ZZZZZZ");
    await waitFor("the invite page", () => there(lost, ".home__dialog--invite input"), 20_000);
    await lost.evaluate(typeInto(".home__dialog--invite input", "Uma"));
    await waitFor("Join the room", () => lost.evaluate<boolean>(press("button", "Join the room")));
    await accept(lost);
    await waitFor("Room not found", () => there(lost, ".problem__ways button"), 10_000);
    await auditSizes(lost, "Room not found", "phone", problem);
    await sees(lost, "Room not found", [[".problem__ways button", "Go to the home page"]]);
    await still(lost, "Room not found");
    await lost.evaluate(press(".problem__ways button", "Go to the home page"));
    await waitFor("the home page after Room not found", () => there(lost, ".home__play"), 5000);

    // ---- Getting back into a room whose server doesn't answer: the loading page ----
    await home(lost);
    await lost.evaluate(press(".front__way button", "Create a room"));
    await waitFor("the waiting room", () => there(lost, ".room .room-code"));
    await lost.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.WebSocket = class { addEventListener() {} removeEventListener() {} close() {} send() {} };` });
    await lost.send("Page.reload");
    await waitFor("the loading page", () => there(lost, ".loading-page .lap"), 20_000);
    await auditSizes(lost, "The loading page", "phone", problem);
    await sees(lost, "The loading page", [[".lap__side button", "Roll"]]);
    await still(lost, "The loading page");
    await shut(lost);
    log("  phone pages: a room not found and the loading page fit on one screen");

    // ---- The results of a long game ----
    const long = await open("The results of a long game", "/local?seed=scenario", `localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS.finished())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")});`);
    await waitFor("the results of a long game", () => there(long, ".results"), 20_000);
    await auditSizes(long, "The results of a long game", "phone", problem);
    await sees(long, "The results of a long game", [[".results__again", "Play again"], [".results__button", "Change players"], [".results__button", "Look at the board"]]);
    for (const size of SIZE_NAMES) {
      await resize(long, size);
      await sleep(350);
      const seen = await long.evaluate<{ words: number; cut: boolean }>(`(() => {
        const plot = document.querySelector(".graph__plot");
        const table = document.querySelector(".results__scroll");
        return { words: (12 * plot.getBoundingClientRect().width) / plot.viewBox.baseVal.width, cut: table.scrollWidth > table.clientWidth + 1 };
      })()`);
      if (seen.words < 10) problem(`The results of a long game, ${size}: the graph's words are ${seen.words.toFixed(1)} px high`);
      if (seen.cut) problem(`The results of a long game, ${size}: the money table is wider than the screen`);
    }
    await shut(long);

    // ---- The whole way, as a player goes it: home page, setup, a game, the results, and again ----
    const player = await open("From home to the results", "/", `if (!sessionStorage.getItem("fresh")) { sessionStorage.setItem("fresh", "1"); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY)}); }`);
    await waitFor("the home page", () => player.evaluate<boolean>(press(".front__corner", "Play on one screen")), 20_000);
    await waitFor("the setup page", () => there(player, ".setup-phone .setup__start"));
    for (let i = 0; i < 4; i++) {
      await player.evaluate(press(".setup__add", "Add player"));
      await sleep(100);
    }
    const rows = await player.evaluate<number>(`document.querySelectorAll(".setup__row").length`);
    if (rows !== 6) problem(`The setup page has ${rows} players after adding up to six`);
    await player.evaluate(press(".setup__piece"));
    await sleep(200);
    if (!(await there(player, ".setup__colors"))) problem("The setup page doesn't offer the other pieces");
    await auditSizes(player, "The setup page with six players", "phone", problem);
    await sees(player, "The setup page with six players", [[".setup__start", "Start game"]]);
    await player.evaluate(press(".setup__piece"));
    for (let i = 0; i < 4; i++) {
      await player.evaluate(press(".setup__remove"));
      await sleep(100);
    }
    await player.evaluate(press(".setup__start", "Start game"));
    await waitFor("the game", () => there(player, ".phone-top [aria-label=Menu]"), 15_000);
    const end = Date.now() + 6000;
    while (Date.now() < end) {
      await player.evaluate(PLAY_STEP);
      await sleep(200);
    }
    // One of the two gives up, as soon as the game lets them.
    const results = await waitFor("the results", async () => {
      if (await there(player, ".results")) return true;
      if (await there(player, ".question")) await player.evaluate(press(".question__go"));
      else if (await there(player, ".bankrupt-link:not(.bankrupt-link--blocked)")) await player.evaluate(press(".bankrupt-link"));
      else if (await there(player, ".sheet")) await player.evaluate(press(".sheet__close"));
      else if (!(await player.evaluate<string>(PLAY_STEP)).startsWith("dialog")) await player.evaluate(press(".phone-top [aria-label=Menu]"));
      return false;
    }, 40_000).then(() => true, () => false);
    if (!results) problem(`From home to the results: they never came. The page says: "${await player.evaluate<string>(`document.body.innerText.replace(/\\s+/g, " ").slice(0, 160)`)}"`);
    else {
      await player.evaluate(press(".results__again", "Play again"));
      await waitFor("the next game", async () => (await there(player, ".game--phone")) && !(await there(player, ".results")), 8000).catch(() => problem("Play again on the results page doesn't start a game"));
      log("  phone pages: from the home page to the results of a game, and into the next one");
    }
  } finally {
    for (const page of [...tabs.keys()]) await shut(page);
  }
}
