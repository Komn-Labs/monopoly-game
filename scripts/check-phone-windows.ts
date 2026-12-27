/**
 * The windows part of the phone browser check (13.2): what `npm run check:browser -- --phone` does after its
 * game on one phone. Each window a game opens is opened from a game made for it (phoneScenarios.ts) and looked
 * at as a thumb needs, at a small phone, a phone and a phone sideways: every button 44 × 44 px or more, the
 * window wholly on the screen, the page not wider than it. Then it is used: a trade is built with both tabs,
 * sent and accepted; money owed is raised by selling and mortgaging until the debt is paid; the bankruptcy
 * question is asked and refused; and the phone's Back button closes the top sheet or card, and leaves the
 * game alone when nothing is open.
 */
import type { GameState } from "../shared/src/index.js";
import { Devtools, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS, type ScenarioName } from "./phoneScenarios.js";
import { SIZE_NAMES, WITH_KEYBOARD, auditSizes, inSight, resize, settle, type SizeName } from "./phoneTools.js";

export interface PhoneWindowsContext {
  debugPort: number;
  site: string;
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
}

/** Presses the first visible button (or link) matching `selector` whose words contain `text`. */
const press = (selector: string, text = "") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getClientRects().length > 0 && el.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(text)}) && el.getAttribute("aria-disabled") !== "true" && !el.disabled);
  found?.click();
  return !!found;
})()`;

const typeInto = (selector: string, text: string) => `(() => {
  const input = [...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getClientRects().length > 0);
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

export async function phoneWindows(ctx: PhoneWindowsContext): Promise<void> {
  const { problem, log, site } = ctx;
  const tabs: Array<{ id: string; page: Devtools }> = [];

  /** A phone page showing a game made for `name`. */
  async function open(name: ScenarioName): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.push({ id: target.id, page });
    page.listeners.push((method, params) => {
      if (method === "Runtime.exceptionThrown") problem(`${name}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`${name}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
      if (method === "Log.entryAdded" && params.entry.level === "error") problem(`${name}: browser error: ${params.entry.text}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await resize(page, "phone");
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // A page in the background doesn't animate: this one is the one being looked at.
    await page.send("Page.bringToFront");
    // Put the game in place once, before the page's own script runs; a reload then keeps what the page saved.
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (!sessionStorage.getItem("scenario")) { sessionStorage.setItem("scenario", "1"); localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS[name]())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")}); }`,
    });
    await page.send("Page.navigate", { url: `${site}/local?seed=scenario` });
    await waitFor(`the game for "${name}"`, () => page.evaluate<boolean>(`!!document.querySelector(".phone-player")`), 30_000);
    await sleep(900);
    return page;
  }

  /** Closes the page's tab, not only the line to it: a tab left open goes on saving its own game over the next one's. */
  const shut = async (page: Devtools) => {
    const tab = tabs.find((t) => t.page === page);
    page.close();
    if (tab) await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${tab.id}`).catch(() => undefined);
  };

  const saved = async (page: Devtools): Promise<GameState> => JSON.parse(await page.evaluate<string>(`localStorage.getItem(${JSON.stringify(SAVED_GAME_KEY)})`)).state;
  const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);
  const needs = async (page: Devtools, what: string, selector: string, text = "") => {
    await waitFor(what, () => page.evaluate<boolean>(press(selector, text)), 8000);
    await sleep(350);
  };
  /**
   * Presses a button that opens something and waits for it to be there, pressing again if a press was too early
   * (the page was still setting up its handlers): a flaky wait is not a check.
   */
  const opens = async (page: Devtools, what: string, selector: string, text: string, opened: string) => {
    for (let tries = 0; tries < 4; tries++) {
      await waitFor(what, () => page.evaluate<boolean>(press(selector, text)), 8000);
      if (await waitFor(`${what} to open`, () => there(page, opened), 2500).then(() => true, () => false)) {
        await sleep(350);
        return;
      }
    }
    throw new Error(`Pressing ${what} never opened ${opened}`);
  };
  const history = async (page: Devtools) => ((await page.send("Page.getNavigationHistory")).currentIndex as number) ?? 0;

  /**
   * Opens `name`'s game, does `steps`, makes sure the window it is about is really open (`expect`: a selector
   * the page must hold, so a game that never reached its window can't pass), and looks at it at every size.
   */
  async function check(name: ScenarioName, what: string, expect: string, steps: (page: Devtools) => Promise<void>, sizes?: readonly SizeName[]) {
    const page = await open(name);
    try {
      await steps(page);
      const opened = await waitFor(`${what} to open`, () => there(page, expect), 8000).then(() => true, () => false);
      if (!opened) {
        problem(`${what}: the window never opened (nothing matches ${expect})`);
        return;
      }
      await auditSizes(page, what, "phone", problem, sizes);
    } finally {
      await shut(page);
    }
  }

  try {
    // ---- Every window, as a thumb meets it ----
    await check("buy", "The Buy window", ".dialog--card .place-card--foot", async () => {});
    await check("auction", "The auction window", ".dialog--card .card-bids", async () => {});
    await check("tax", "The Income Tax window", ".dialog--card .tax-card", async () => {});
    await check("card", "A drawn card", ".dialog-backdrop .place-card--drawn", async (page) => {
      await page.evaluate(press(".dice--tap, .roll-button--tap"));
      await waitFor("the drawn card", () => there(page, ".dialog-backdrop .place-card--drawn"), 15_000);
    });
    await check("jail", "The jail choices", ".action-bar .roll-button, .action-bar .secondary-button", async () => {});
    await check("manage", "The Properties sheet", ".sheet", async (page) => void (await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet")));
    await check("manage", "A property's card", ".dialog-backdrop .place-card .card-action", async (page) => {
      await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
      await opens(page, "a property", ".sheet button", "Amber Hill", ".dialog-backdrop .place-card");
      await waitFor("the property card", () => there(page, ".dialog-backdrop .place-card"));
    });
    await check("manage", "The menu", ".sheet", async (page) => void (await opens(page, "the menu", ".phone-top button[aria-label=Menu]", "", ".sheet")));
    await check("trade", "The Trade sheet", ".sheet", async (page) => void (await opens(page, "Trade", ".phone-bar button", "Trade", ".sheet")));
    await check("trade", "The trade window", ".deal .deal__tab", async (page) => {
      await opens(page, "Trade", ".phone-bar button", "Trade", ".sheet");
      await opens(page, "Ben", ".sheet button", "Ben", ".deal");
      await waitFor("the trade window", () => there(page, ".deal"));
      await needs(page, "the You receive tab", ".deal__tab", "You receive");
    });
    await check("offer", "An offer to answer", ".deal .deal__button--gold", async (page) => {
      await opens(page, "Trade", ".phone-bar button", "Trade", ".sheet");
      // The offer may already have opened by itself (it can pop up when a player's turn begins).
      if (!(await there(page, ".deal"))) await opens(page, "Open", ".sheet button", "Open", ".deal");
    });
    await check("broke", "The bankruptcy question", ".question", async (page) => {
      await opens(page, "the menu", ".phone-top button[aria-label=Menu]", "", ".sheet");
      await opens(page, "Declare bankruptcy", ".bankrupt-link", "", ".question");
      await waitFor("the question", () => there(page, ".question"));
    });
    log("  phone windows: every window fits, and every button in it is 44 px or more, at three sizes");

    // ---- A trade, built with both tabs, sent and accepted ----
    {
      const page = await open("trade");
      try {
        await opens(page, "Trade", ".phone-bar button", "Trade", ".sheet");
        await opens(page, "Ben", ".sheet button", "Ben", ".deal");
        await waitFor("the trade window", () => there(page, ".deal"));
        // The two tabs: only the side being looked at shows.
        const visible = () => page.evaluate<number>(`[...document.querySelectorAll(".deal__half")].filter((el) => el.getClientRects().length > 0).length`);
        if ((await visible()) !== 1) problem(`The trade window shows ${await visible()} sides at once on a phone, expected one (the tabs)`);
        await needs(page, "Amber Hill to give", ".deal__line", "Amber Hill");
        await needs(page, "the You receive tab", ".deal__tab", "You receive");
        await page.evaluate(typeInto(".deal__cash-box input", "100"));
        await needs(page, "Royal Heights to receive", ".deal__line", "Royal Heights");
        const counts = await page.evaluate<string[]>(`[...document.querySelectorAll(".deal__tab")].map((el) => el.textContent.trim())`);
        if (counts.join("|") !== "You give1|You receive2") problem(`The trade's tabs say ${JSON.stringify(counts)}, expected one thing to give and two to receive`);
        await needs(page, "Send offer", ".deal__button--gold", "Send offer");
        // Ben answers on the same screen: the offer opens for him by itself.
        await waitFor("the offer window", () => page.evaluate<boolean>(`/An offer from/.test(document.querySelector(".deal__title")?.textContent ?? "")`));
        await needs(page, "Accept", ".deal__button--gold", "Accept");
        await waitFor("the trade to be made", async () => (await saved(page)).properties[16]?.owner === "p2", 10_000);
        const after = await saved(page);
        if (after.properties[39]?.owner !== "p1") problem("After the trade Ann doesn't have Royal Heights");
        if (after.players[0]!.cash !== 1600 || after.players[1]!.cash !== 1400) problem(`After the trade the money is ${after.players[0]!.cash} and ${after.players[1]!.cash}, expected 1600 and 1400`);
        log("  phone windows: a trade was built with both tabs, sent and accepted");
      } finally {
        await shut(page);
      }
    }

    // ---- The keyboard is up in the trade window: what is typed can be seen, and what a finger is on doesn't move ----
    {
      const page = await open("trade");
      try {
        await opens(page, "Trade", ".phone-bar button", "Trade", ".sheet");
        await opens(page, "Ben", ".sheet button", "Ben", ".deal");
        await needs(page, "Amber Hill to give", ".deal__line", "Amber Hill");
        const middle = () => page.evaluate<string>(`(() => { const r = document.querySelector(".deal__step").getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top); })()`);
        const before = await middle();
        await page.evaluate(`[...document.querySelectorAll(".deal__cash-box input")].find((el) => el.getClientRects().length > 0).focus()`);
        await settle(page);
        if ((await middle()) !== before) problem("In the trade window the buttons move when the cash box is tapped, before any keyboard is up");
        for (const [name, size] of [...WITH_KEYBOARD, ["on a phone sideways", { width: 844, height: 176 }]] as const) {
          await resize(page, size);
          await settle(page);
          for (const [what, selector] of [["the cash box", ".deal__cash-box input"], ["the button for more cash", ".deal__step"]] as const) {
            const where = await page.evaluate<string>(inSight(selector));
            if (where) problem(`The keyboard up over a trade, ${name}: ${what} can't be seen (${where})`);
          }
          if (!(await page.evaluate<boolean>(`document.activeElement.matches(".deal__cash-box input")`))) problem(`The keyboard up over a trade, ${name}: the cash box lost the keyboard`);
        }
        await resize(page, "phone");
        await settle(page);
        const kept = await page.evaluate<string>(`document.querySelector(".deal__tab").textContent`);
        if (!kept.includes("1")) problem("The keyboard came and went, and the trade being made was lost");
        log("  phone windows: with the keyboard up over a trade, the cash being typed is in sight");
      } finally {
        await shut(page);
      }
    }

    // ---- What a sheet opens is in front of it, also when another window is open already ----
    {
      const page = await open("buy");
      try {
        await waitFor("the Buy window", () => there(page, ".dialog--card .place-card--foot"));
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await needs(page, "a property on the sheet", ".sheet button", "Amber Hill");
        const wrong = await page.evaluate<string>(inSight(".card-close"));
        if (wrong) problem(`With the Buy window open, the property pressed on the Properties sheet can't be seen (${wrong})`);
        if (await there(page, ".sheet")) problem("With the Buy window open, the Properties sheet stays over the property that was pressed on it");
        await page.evaluate(press(".dialog-backdrop .card-close, .dialog-backdrop [aria-label=Close]"));
        await opens(page, "the menu", ".phone-top button[aria-label=Menu]", "", ".sheet");
        await opens(page, "New game", ".sheet button", "New game", ".question");
        const question = await page.evaluate<string>(inSight(".question .roll-button"));
        if (question) problem(`With the Buy window open, the question about a new game can't be seen (${question})`);
        // Escape, which our apps send for Back: only the window on top.
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await sleep(400);
        if (await there(page, ".question")) problem("Escape doesn't close the question about a new game");
        if (!(await there(page, ".place-card--foot"))) problem("Escape closed the Buy window, which only an answer closes");
        log("  phone windows: what a sheet opens is in front, also over the Buy window");
      } finally {
        await shut(page);
      }
    }

    // ---- Raising money when owing: sell houses and mortgage until the debt is paid ----
    {
      const page = await open("debt");
      try {
        const owed = (await saved(page)).debts.reduce((sum, debt) => sum + debt.amount, 0);
        if (owed <= 0) problem("The debt game starts with no debt");
        const words = await page.evaluate<string>(`document.querySelector(".next-step")?.textContent ?? ""`);
        if (/click/i.test(words)) problem(`Owing, the phone is told to click: "${words}"`);
        for (let round = 0; round < 16 && (await saved(page)).debts.length > 0; round++) {
          await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
          const rows = await page.evaluate<string[]>(`[...document.querySelectorAll(".sheet button")].map((el) => el.textContent.replace(/\\s+/g, " ").trim()).filter((text) => /Hill|Boulevard|Court|Station/.test(text))`);
          let did = false;
          for (const row of rows) {
            const name = row.split(" ").slice(0, 2).join(" ");
            await page.evaluate(press(".sheet button", name));
            await waitFor("the property card", () => there(page, ".dialog-backdrop .place-card"), 8000).catch(() => undefined);
            if (await page.evaluate<boolean>(press(".card-action--sellBuilding"))) did = true;
            else if (await page.evaluate<boolean>(press(".card-action--mortgage"))) did = true;
            await sleep(500);
            await page.evaluate(press(".dialog-backdrop .card-close, .dialog-backdrop [aria-label=Close]"));
            await sleep(400);
            if (did) break;
            if (!(await there(page, ".sheet"))) await page.evaluate(press(".phone-bar button", "Properties"));
          }
          if (await there(page, ".sheet")) await page.evaluate(press(".sheet__close"));
          await sleep(500);
          if (!did) break;
        }
        const after = await saved(page);
        if (after.debts.length > 0) problem(`Selling and mortgaging on the phone didn't pay what Ann owed: ${after.debts.map((d) => d.amount).join(", ")} still owed`);
        if (after.players[0]!.cash < 0) problem("Ann ended with less than nothing");
        log(`  phone windows: owing $${owed}, houses were sold and properties mortgaged until it was paid`);
      } finally {
        await shut(page);
      }
    }

    // ---- The bankruptcy question is asked, and "keep playing" keeps the game ----
    {
      const page = await open("broke");
      try {
        await opens(page, "the menu", ".phone-top button[aria-label=Menu]", "", ".sheet");
        await opens(page, "Declare bankruptcy", ".bankrupt-link", "", ".question");
        await waitFor("the question", () => there(page, ".question"));
        await needs(page, "the safe answer", ".question .roll-button");
        await sleep(400);
        if ((await saved(page)).players[0]!.bankrupt) problem("Refusing the bankruptcy question still declared bankruptcy");
        if (await there(page, ".question")) problem("The bankruptcy question stays after the safe answer");
        log("  phone windows: the bankruptcy question was asked and refused");
      } finally {
        await shut(page);
      }
    }

    // ---- The phone's Back button closes the top sheet or card and never leaves the game ----
    {
      const page = await open("manage");
      try {
        const start = await history(page);
        const path = await page.evaluate<string>(`location.pathname + location.search`);
        const back = async () => {
          await page.evaluate(`history.back()`);
          await sleep(500);
        };
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        if ((await history(page)) !== start + 1) problem("Opening a sheet doesn't give Back something to close");
        await back();
        if (await there(page, ".sheet")) problem("Back doesn't close the sheet");
        if ((await page.evaluate<string>(`location.pathname + location.search`)) !== path) problem("Back from a sheet left the game's page");
        // A card opened from the sheet: one Back closes it, and the page is back where it was.
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await opens(page, "a property", ".sheet button", "Amber Hill", ".dialog-backdrop .place-card");
        await waitFor("the property card", () => there(page, ".dialog-backdrop .place-card"));
        await back();
        await sleep(300);
        if (await there(page, ".dialog-backdrop .place-card")) problem("Back doesn't close the property card");
        if ((await history(page)) !== start) problem(`After Back closed the card, the history is ${await history(page)}, expected ${start}: a Back is wasted`);
        // Closed with its own button: no entry is left for Back to waste itself on.
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await needs(page, "Close", ".sheet__close");
        await sleep(500);
        if ((await history(page)) !== start) problem("A sheet closed with its X leaves an entry behind in the history");
        // The Android app closes a window with Escape: the entry goes then too.
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await sleep(500);
        if (await there(page, ".sheet")) problem("Escape doesn't close the sheet");
        if ((await history(page)) !== start) problem("A sheet closed with Escape leaves an entry behind in the history");
        // The page reloaded with a sheet open: its old entry must not eat the next Back.
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await page.send("Page.reload");
        await waitFor("the game after the reload", () => there(page, ".phone-player"), 20_000);
        await sleep(600);
        await opens(page, "Properties", ".phone-bar button", "Properties", ".sheet");
        await back();
        if (await there(page, ".sheet")) problem("After a reload the first Back doesn't close the next sheet (an old entry took it)");
      } finally {
        await shut(page);
      }
      // A property's card over an offer: one Back each, and the game is still there.
      const over = await open("offer");
      const before = await history(over);
      try {
        await waitFor("the offer to pop up or be opened", async () => {
          if (await there(over, ".deal")) return true;
          await over.evaluate(`(document.querySelector(".sheet [class*=offer] button") ?? [...document.querySelectorAll(".phone-bar button")].find((b) => b.textContent.includes("Trade")))?.click()`);
          await sleep(500);
          return false;
        }, 10_000);
        await over.evaluate(`document.querySelector(".tile--clickable").click()`);
        await waitFor("the card over the offer", () => there(over, ".place-card"));
        await over.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await over.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await sleep(500);
        if ((await there(over, ".place-card")) || !(await there(over, ".deal"))) problem("With a card over an offer, Escape doesn't close the card alone");
        await over.evaluate(`document.querySelector(".tile--clickable").click()`);
        await waitFor("the card over the offer again", () => there(over, ".place-card"));
        for (const [left, gone] of [[".deal", ".place-card"], [".game--phone", ".deal"]] as const) {
          const { entries, currentIndex } = await over.send("Page.getNavigationHistory");
          await over.send("Page.navigateToHistoryEntry", { entryId: entries[currentIndex - 1].id });
          await sleep(700);
          if (await there(over, gone)) problem(`With a card over an offer, Back doesn't close ${gone}`);
          if (!(await there(over, left))) problem(`With a card over an offer, Back closed ${gone} and took ${left} with it`);
        }
        if ((await history(over)) !== before) problem(`After an offer and a card closed with Back, the history is ${await history(over)}, expected ${before}`);
        log("  phone windows: Back closes the top sheet or card, and a closed one leaves nothing behind");
      } finally {
        over.close();
      }
    }
  } finally {
    for (const { id } of tabs) await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${id}`).catch(() => undefined);
  }
}
