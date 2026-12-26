/**
 * The tablet part of the browser check (13.6): what `npm run check:browser -- --tablet` does after its game on a
 * tablet. At 768 × 1024 and 1180 × 820, in the theme the check plays in, it opens every window from a game made for it
 * (phoneScenarios.ts) and requires the computer layout, wholly on the screen, with every button 44 × 44 px or more.
 * Then with real touches: the dice roll at a tap, a button that can't be used says why at a tap, and one that can does
 * its work without a tip. Last, two tablets play online, with the chat in sight and everything still on the screen.
 */
import { Devtools, PLAY_STEP, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS, type ScenarioName } from "./phoneScenarios.js";
import { TABLET_SIZES, auditSizes, resize, type SizeName } from "./phoneTools.js";

export interface TabletContext {
  debugPort: number;
  site: string;
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
}

/** The parts of the computer layout that must be there and wholly on the screen, and whether the page scrolls. */
export const TABLET_LAYOUT = `(() => {
  const wrong = [];
  if (document.querySelector(".game--phone")) wrong.push("it has the phone layout");
  for (const part of [".board", ".side", ".game-menu", ".side__frame", ...(document.querySelector(".game--chat") ? [".chat-column", ".chat__input"] : [])]) {
    const box = document.querySelector(part)?.getBoundingClientRect();
    if (!box || box.width < 40 || box.height < 30) wrong.push(part + " is missing");
    else if (box.top < -1 || box.left < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1) wrong.push(part + " is not wholly on the screen");
  }
  // What is in the frame stays in it: the trades' row was once cut in half.
  const frame = document.querySelector(".side__frame")?.getBoundingClientRect();
  const title = document.querySelector(".offers__title")?.getBoundingClientRect();
  if (frame && title && title.height > 0 && title.bottom > frame.bottom + 1 && !document.querySelector(".game--chat")) wrong.push("the trades run out of their frame");
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) wrong.push("the page scrolls (" + document.documentElement.scrollWidth + " × " + document.documentElement.scrollHeight + ")");
  return wrong;
})()`;

const press = (selector: string, text = "") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getClientRects().length > 0 && el.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(text)}) && !el.disabled);
  found?.click();
  return !!found;
})()`;

const typeInto = (selector: string, text: string) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

export async function tablets(ctx: TabletContext): Promise<void> {
  const { problem, log, site } = ctx;
  const tabs = new Map<Devtools, string>();

  async function open(what: string, size: SizeName, url: string, scenario?: ScenarioName): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.set(page, target.id);
    page.listeners.push((method, params) => {
      if (method === "Runtime.exceptionThrown") problem(`${what}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`${what}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await resize(page, size);
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.send("Page.bringToFront");
    if (scenario) {
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `if (location.protocol.startsWith("http") && !sessionStorage.getItem("scenario")) { sessionStorage.setItem("scenario", "1"); localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS[scenario]())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")}); }`,
      });
    }
    await page.send("Page.navigate", { url: site + url });
    return page;
  }
  const shut = async (page: Devtools) => {
    page.close();
    await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${tabs.get(page)}`).catch(() => undefined);
    tabs.delete(page);
  };
  const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);
  const layout = async (page: Devtools, what: string) => {
    for (const wrong of await page.evaluate<string[]>(TABLET_LAYOUT)) problem(`${what}: ${wrong}`);
  };
  const game = async (scenario: ScenarioName, size: SizeName) => {
    const page = await open(scenario, size, "/local?seed=scenario", scenario);
    await waitFor(`the game for "${scenario}"`, () => there(page, ".players .player, .phone-player"), 20_000);
    await sleep(500);
    return page;
  };
  /** A real finger on the middle of an element. */
  const tap = async (page: Devtools, selector: string) => {
    const at = await page.evaluate<{ x: number; y: number }>(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(250);
  };

  /** Each window: the game it opens from, what must then be on the page, and how it is opened. */
  const windows: Array<{ what: string; scenario: ScenarioName; expect: string; open?: (page: Devtools) => Promise<unknown> }> = [
    { what: "The game", scenario: "crowd", expect: ".action-bar .roll-button" },
    { what: "The Buy window", scenario: "buy", expect: ".dialog--card .place-card--foot" },
    { what: "The auction", scenario: "auction", expect: ".dialog--card .card-bids" },
    { what: "Income Tax", scenario: "tax", expect: ".dialog--card .tax-card" },
    { what: "The jail choices", scenario: "jail", expect: ".action-bar .secondary-button, .action-bar .roll-button + .roll-button" },
    { what: "A property's card", scenario: "manage", expect: ".dialog--card .card-action", open: (page) => page.evaluate(press(".holding", "Amber Hill")) },
    { what: "The trade window", scenario: "trade", expect: ".deal .deal__line", open: (page) => page.evaluate(press(".player__trade")) },
    {
      what: "An offer to answer",
      scenario: "offer",
      expect: ".deal .deal__button--gold",
      open: async (page) => {
        if (!(await there(page, ".offers__button"))) await page.evaluate(press(".offers__toggle"));
        await sleep(200);
        await page.evaluate(press(".offers__button", "Open"));
      },
    },
    { what: "The bankruptcy question", scenario: "broke", expect: ".question", open: (page) => page.evaluate(press(".bankrupt-link")) },
  ];

  try {
    for (const { what, scenario, expect, open: opens } of windows) {
      const page = await game(scenario, "tablet upright");
      await opens?.(page);
      if (await waitFor(what, () => there(page, expect), 6000).then(() => true, () => false)) {
        await auditSizes(page, what, "tablet upright", problem, TABLET_SIZES);
        for (const size of TABLET_SIZES) {
          await resize(page, size);
          await sleep(250);
          await layout(page, `${what}, ${size}`);
        }
      } else problem(`${what}: it never opened on a tablet (nothing matches ${expect})`);
      await shut(page);
    }
    log("  tablet: every window fits, with 44 px buttons, upright and sideways");

    // ---- A finger on the page: tips, then the dice ----
    {
      const page = await game("buy", "tablet upright");
      await tap(page, ".player__trade:disabled");
      const why = await page.evaluate<string>(`document.querySelector(".tap-tip")?.textContent ?? ""`);
      if (!/before you roll/.test(why)) problem(`A tap on a Trade button that can't be used doesn't say why (tip: "${why}")`);
      const box = await page.evaluate<boolean>(`(() => { const r = document.querySelector(".tap-tip")?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`);
      if (!box) problem("The tip is not wholly on the screen");
      await shut(page);
    }
    {
      const page = await game("trade", "tablet sideways");
      if (await page.evaluate<boolean>(`[...document.querySelectorAll(".shortcut")].some((el) => el.getClientRects().length > 0)`)) problem("A tablet is told to press a key");
      await tap(page, ".player__trade");
      if (!(await there(page, ".deal"))) problem("A tap on Trade doesn't open the trade window");
      if (await there(page, ".tap-tip")) problem("A button that works shows a tip as well as working");
      await page.evaluate(press(".deal .card-close"));
      await waitFor("the trade window to close", async () => !(await there(page, ".deal")), 5000);
      const before = await page.evaluate<string>(`localStorage.getItem(${JSON.stringify(SAVED_GAME_KEY)})`);
      if (!(await there(page, ".dice--tap"))) problem("The dice can't be tapped on a tablet");
      else {
        await tap(page, ".dice--tap");
        await waitFor("the roll", async () => (await page.evaluate<string>(`localStorage.getItem(${JSON.stringify(SAVED_GAME_KEY)})`)) !== before, 5000).catch(() => problem("A tap on the dice doesn't roll them on a tablet"));
      }
      await shut(page);
    }
    log("  tablet: a tap explains what can't be used, opens what can, and rolls the dice");

    // ---- Two tablets online: the chat has its place too ----
    const host = await open("Tablet host", "tablet upright", "/");
    await waitFor("the home page", () => host.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`), 20_000);
    await host.evaluate(typeInto(".home__start input", "Tia"));
    await host.evaluate(press(".home__start button", "Create a room"));
    await waitFor("the terms or the room", async () => (await there(host, ".terms")) || (await there(host, ".room")), 10_000);
    if (await there(host, ".terms")) {
      await host.evaluate(`document.querySelector(".terms__agree input").click()`);
      await waitFor("Accept and play", () => host.evaluate<boolean>(press(".terms button", "Accept and play")));
    }
    await waitFor("the waiting room", () => there(host, ".room .room-code"));
    const code = (await host.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
    await sleep(500);
    await auditSizes(host, "The waiting room", "tablet upright", problem, TABLET_SIZES);
    const guest = await open("Tablet guest", "tablet sideways", `/room/${code}`);
    await waitFor("the invite page", () => there(guest, ".home__dialog--invite input"));
    await auditSizes(guest, "The invite page", "tablet sideways", problem, TABLET_SIZES);
    await guest.evaluate(typeInto(".home__dialog--invite input", "Uma"));
    await waitFor("Join the room", () => guest.evaluate<boolean>(press("button", "Join the room")));
    await waitFor("Start game", () => host.evaluate<boolean>(press(".room__start", "Start game")), 15_000);
    await waitFor("the game on both tablets", async () => (await there(host, ".players .player")) && (await there(guest, ".players .player")), 20_000);
    const end = Date.now() + 12_000;
    while (Date.now() < end) {
      for (const page of [host, guest]) await page.evaluate(PLAY_STEP);
      await sleep(200);
    }
    for (const [name, page] of [["host", host], ["guest", guest]] as const) {
      for (const size of TABLET_SIZES) {
        await resize(page, size);
        await sleep(350);
        await layout(page, `Online, the ${name}'s tablet, ${size}`);
      }
    }
    // The keyboard makes the page short: a tablet sideways must not turn into a phone, which would close the chat being typed in.
    await resize(guest, { width: 1180, height: 450 });
    await sleep(300);
    if (!(await there(guest, ".chat-column .chat__input"))) problem("With the keyboard up a sideways tablet loses the chat it is typing in");
    log("  tablet: two tablets played online, with the chat in sight both ways, and with the keyboard up");
    await host.screenshot("tablet-online");
  } finally {
    for (const page of [...tabs.keys()]) await shut(page);
  }
}
