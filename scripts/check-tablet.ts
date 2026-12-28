/**
 * The tablet part of the browser check (13.6): what `npm run check:browser -- --tablet` does after its game on a
 * tablet. At 768 × 1024 and 1180 × 820, in the theme the check plays in, it opens every window from a game made for it
 * (phoneScenarios.ts) and requires the computer layout, wholly on the screen, with every button 44 × 44 px or more.
 * Then with real touches: the dice roll at a tap, a button that can't be used says why at a tap, and one that can does
 * its work without a tip. Last, two tablets and two bots play online: at every tablet's size, nearly square ones and with the
 * keyboard up, everything stays on the screen, and the messages keep room to be read, also in the live chat.
 */
import { agree, createRoom, Devtools, HOME_NAME, PLAY_STEP, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS, type ScenarioName } from "./phoneScenarios.js";
import { overlaps, TABLET_SIZES, auditSizes, inSight, resize, type SizeName } from "./phoneTools.js";

/** Other tablets, held upright and sideways; two thirds of an iPad's screen; and upright ones with the keyboard up. */
const MORE_SIZES = [
  [1024, 768], [1080, 810], [960, 600], [744, 1133], [1133, 744], [810, 1080], [820, 1180], [1024, 1366], [1366, 1024], [800, 1280], [1280, 800], [782, 820], [800, 830], [768, 640],
] as const;
/** The least the messages may have: two of them. */
const MESSAGES_PX = 110;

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
    else if (box.top < -1 || box.left < -1 || box.bottom > document.documentElement.clientHeight + 1 || box.right > document.documentElement.clientWidth + 1) wrong.push(part + " is not wholly on the screen");
  }
  // What is in the frame stays in it: the trades' row was once cut in half.
  const frame = document.querySelector(".side__frame")?.getBoundingClientRect();
  const title = document.querySelector(".offers__title")?.getBoundingClientRect();
  if (frame && title && title.height > 0 && title.bottom > frame.bottom + 1 && !document.querySelector(".game--chat, .sheet")) wrong.push("the trades run out of their frame");
  // The turn, the dice and the buttons stay in the middle of the board, off its tiles.
  const middle = document.querySelector(".board__center")?.getBoundingClientRect();
  for (const part of [".turn > strong", ".dice", ".action-bar"]) {
    const box = document.querySelector(".board__center > " + part)?.getBoundingClientRect();
    if (middle && box && box.height > 0 && (box.top < middle.top - 1 || box.bottom > middle.bottom + 1 || box.left < middle.left - 1 || box.right > middle.right + 1)) wrong.push(part + " runs over the board's tiles");
  }
  // "Ann's turn" is one line: in two it covers what the theme draws above it.
  const turn = document.querySelector(".board__center > .turn > strong");
  if (turn && turn.textContent.length <= 14 && turn.getBoundingClientRect().height > 1.7 * parseFloat(getComputedStyle(turn).fontSize)) wrong.push('"' + turn.textContent + '" breaks into two lines');
  if (document.documentElement.scrollHeight > document.documentElement.clientHeight + 1 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) wrong.push("the page scrolls (" + document.documentElement.scrollWidth + " × " + document.documentElement.scrollHeight + ")");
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
    { what: "A drawn card", scenario: "card", expect: ".dialog-backdrop .place-card--drawn", open: (page) => page.evaluate(press(".action-bar .roll-button")) },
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
    { what: "Owing money", scenario: "debt", expect: ".action-bar" },
    { what: "The bankruptcy question", scenario: "broke", expect: ".question", open: (page) => page.evaluate(press(".bankrupt-link")) },
  ];

  try {
    for (const { what, scenario, expect, open: opens } of windows) {
      const page = await game(scenario, "tablet upright");
      await opens?.(page);
      if (await waitFor(what, () => there(page, expect), 15_000).then(() => true, () => false)) {
        await auditSizes(page, what, "tablet upright", problem, TABLET_SIZES);
        for (const size of [...TABLET_SIZES, { width: 782, height: 820 }]) {
          await resize(page, size);
          await sleep(250);
          await layout(page, `${what}, ${typeof size === "string" ? size : "782 × 820"}`);
        }
      } else problem(`${what}: it never opened on a tablet (nothing matches ${expect})`);
      await shut(page);
    }
    // The pages before and after a game (13.3): sizes for a finger, nothing cut off at the side.
    {
      const results = await open("The results", "tablet upright", "/local?seed=scenario", "finished");
      await waitFor("the results", () => there(results, ".results .graph__plot"), 20_000);
      await auditSizes(results, "The results", "tablet upright", problem, TABLET_SIZES);
      // Or the setup page would go straight back to this game.
      await results.evaluate(`localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY)})`);
      await shut(results);
      const setup = await open("The setup page", "tablet upright", "/");
      await waitFor("the home page", () => setup.evaluate<boolean>(`document.querySelector(".home__play")?.disabled === false`), 20_000);
      await auditSizes(setup, "The home page", "tablet upright", problem, TABLET_SIZES);
      await setup.evaluate(press(".home__local", "Play on one screen"));
      await waitFor("the setup page", () => there(setup, ".setup__start"));
      await setup.evaluate(press(".setup__piece"));
      await sleep(200);
      await auditSizes(setup, "The setup page", "tablet upright", problem, TABLET_SIZES);
      await shut(setup);
    }
    log("  tablet: the windows, the results, the home and the setup page fit, with 44 px buttons, upright and sideways");

    // ---- A finger on the page: tips, then the dice ----
    {
      const page = await game("buy", "tablet upright");
      await tap(page, ".player__trade:disabled");
      const why = await page.evaluate<string>(`document.querySelector(".tap-tip")?.textContent ?? ""`);
      if (!/before you roll/.test(why)) problem(`A tap on a Trade button that can't be used doesn't say why (tip: "${why}")`);
      const box = await page.evaluate<boolean>(`(() => { const r = document.querySelector(".tap-tip")?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= document.documentElement.clientWidth && r.bottom <= document.documentElement.clientHeight; })()`);
      if (!box) problem("The tip is not wholly on the screen");
      await sleep(3000);
      if (await there(page, ".tap-tip")) problem("The tip never goes away");
      // The button at the very edge explains itself in its own words, not in a tip as well.
      await tap(page, ".player__trade:disabled");
      await resize(page, "tablet sideways");
      await sleep(300);
      if (await there(page, ".tap-tip")) problem("The tip stays, pointing at nothing, after the tablet is turned");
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
    // Which way the chat stands is the page's own: beside the board or under it, or a sheet from its button where the page is too narrow.
    const openChat = async (page: Devtools) => {
      await waitFor("the chat", async () => {
        if (await there(page, ".chat__input")) return true;
        await page.evaluate(press(".game-menu__chat"));
        return false;
      }, 10_000);
    };
    /** Writes a message until it is in the chat. The bots play on: a window that opens for this player (Buy, an auction) closes the sheet, as it should. */
    const say = async (page: Devtools, text: string) => {
      const mine = () => page.evaluate<boolean>(`[...document.querySelectorAll(".chat__line--mine")].some((line) => line.textContent.includes(${JSON.stringify(text)}))`);
      for (let tries = 0; tries < 5; tries++) {
        await openChat(page);
        if (await mine()) return;
        if (!(await page.evaluate(typeInto(".chat__input", text)).then(() => true, () => false))) continue;
        await sleep(100);
        await page.evaluate(press(".chat__send"));
        if (await waitFor("the message", mine, 2000).then(() => true, () => false)) return;
      }
      problem(`A message written on a tablet never got into the chat: "${text}"`);
    };
    const closeChat = async (page: Devtools) => {
      await page.evaluate(press(".sheet__close"));
      await sleep(300);
    };
    const host = await open("Tablet host", "tablet upright", "/");
    await waitFor("the home page", () => host.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`), 20_000);
    await host.evaluate(typeInto(HOME_NAME, "Tia"));
    await createRoom(host);
    await waitFor("the terms or the room", async () => (await there(host, ".terms")) || (await there(host, ".room")), 10_000);
    if (await there(host, ".terms")) {
      await auditSizes(host, "The terms", "tablet upright", problem, TABLET_SIZES);
      await agree(host);
    }
    await waitFor("the waiting room", () => there(host, ".room .room-code"));
    const code = (await host.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
    await sleep(500);
    await auditSizes(host, "The waiting room", "tablet upright", problem, TABLET_SIZES);
    for (let seats = 0; seats < 2; seats++) {
      await waitFor("Add bot", () => host.evaluate<boolean>(press(".stage__add-bot")), 8000);
      await sleep(400);
    }
    const guest = await open("Tablet guest", "tablet sideways", `/room/${code}`);
    await waitFor("the invite page", () => there(guest, ".home__dialog--invite input"));
    await auditSizes(guest, "The invite page", "tablet sideways", problem, TABLET_SIZES);
    // Two words: a bot may be called Uma, and a name in the room is refused.
    await guest.evaluate(typeInto(".home__dialog--invite input", "Uma B"));
    await waitFor("Join the room", () => guest.evaluate<boolean>(press("button", "Join the room")));
    // Two bots are enough to start: a host who doesn't wait for the guest starts without them on a slow computer.
    await waitFor("the guest in the host's room", () => host.evaluate<boolean>(`[...document.querySelectorAll(".stage__seat")].some((seat) => seat.textContent.includes("Uma B"))`), 20_000);
    await waitFor("Start game", () => host.evaluate<boolean>(press(".room__start", "Start game")), 15_000);
    await waitFor("the game on both tablets", async () => (await there(host, ".players .player")) && (await there(guest, ".players .player")), 20_000);
    const end = Date.now() + 12_000;
    while (Date.now() < end) {
      for (const page of [host, guest]) await page.evaluate(PLAY_STEP);
      await sleep(200);
    }
    // Words in the chat from both, and the host in the live chat: the messages need room beside all of that.
    for (let i = 0; i < 3; i++) {
      for (const page of [host, guest]) {
        await say(page, `Message ${i + 1}: shall we trade after this turn?`);
      }
    }
    const said = await host.evaluate<number>(`document.querySelectorAll(".chat-column .chat__line").length`);
    if (said < 6) problem(`The chat on a tablet shows ${said} of the 6 messages`);
    await closeChat(guest);
    const room = async (page: Devtools, what: string, least = MESSAGES_PX) => {
      const high = await page.evaluate<number>(`document.querySelector(".chat__messages")?.clientHeight ?? 0`);
      if (high < least) problem(`${what}: the chat's messages have ${high} px, expected ${least} or more`);
      const below = await page.evaluate<number>(`(() => { const list = document.querySelector(".chat__messages"); return list ? list.scrollHeight - list.scrollTop - list.clientHeight : 0; })()`);
      if (below > 24) problem(`${what}: the newest message is ${Math.round(below)} px below what the chat shows`);
    };
    await host.send("Page.bringToFront");
    // This tab was behind the guest's: it may be told what it missed, and nothing under that sheet can be typed in.
    await waitFor("what the host missed", () => host.evaluate<boolean>(press(".away__go")), 3000).catch(() => undefined);
    for (const inCall of [false, true]) {
      if (inCall) {
        await host.evaluate(press(".call__button--join", "Join live chat"));
        if (!(await waitFor("the live chat", () => there(host, ".call--in"), 10_000).then(() => true, () => false))) {
          problem("The live chat can't be joined on a tablet");
          break;
        }
      }
      for (const size of [...TABLET_SIZES, ...MORE_SIZES.map(([width, height]) => ({ width, height }))]) {
        await resize(host, size);
        await sleep(300);
        const what = `Online${inCall ? ", in the live chat" : ""}, ${typeof size === "string" ? size : `${size.width} × ${size.height}`}`;
        await layout(host, what);
        if (!(await there(host, ".chat-column"))) {
          const button = await host.evaluate<string>(inSight(".game-menu__chat"));
          if (button) problem(`${what}: the button that opens the chat can't be pressed (${button})`);
        }
        await openChat(host);
        // With the keyboard up (640 px high) the box being typed in matters, not the messages.
        if (typeof size === "string" || size.height > 700) await room(host, what);
        const board = await host.evaluate<number>(`document.querySelector(".board").getBoundingClientRect().width`);
        if (board < 300) problem(`${what}: the board is only ${Math.round(board)} px wide`);
        await closeChat(host);
      }
    }
    // The keyboard makes the page short: a tablet sideways, a small one too, must not turn into a phone, which would take the chat being typed in away.
    for (const [width, height, short] of [[1180, 820, 450], [962, 601, 300]] as const) {
      await resize(host, { width, height });
      await sleep(300);
      await openChat(host);
      await host.evaluate(`document.querySelector(".chat__input").focus()`);
      await host.evaluate(typeInto(".chat__input", "Half a mess"));
      await resize(host, { width, height: short });
      await sleep(300);
      const kept = await host.evaluate<string>(`document.querySelector(".chat__input")?.value ?? "(no box)"`);
      const now = () => host.evaluate<string>(`"the focus is on " + (document.activeElement?.className || document.activeElement?.tagName) + ", the open window: " + (document.querySelector("[role=dialog]")?.textContent.slice(0, 60) ?? "none")`);
      if (kept !== "Half a mess") problem(`With the keyboard up at ${width} × ${short} the chat being typed in is lost: ${kept} (${await now()})`);
      else {
        await layout(host, `The keyboard up at ${width} × ${short}`);
        await resize(host, { width, height });
        await sleep(300);
        const after = await host.evaluate<string>(`document.querySelector(".chat__input")?.value ?? "(no box)"`);
        if (after !== "Half a mess") problem(`After the keyboard closed at ${width} × ${height} the message being typed is lost: ${after}`);
      }
    }
    // Turned from the small tablet's sideways page to its upright one, which is a phone's, and back: the message half written stays.
    await resize(host, { width: 960, height: 600 });
    await sleep(300);
    await openChat(host);
    await host.evaluate(typeInto(".chat__input", "Half a mess"));
    await host.evaluate(`document.activeElement.blur()`);
    for (const [width, height] of [[600, 960], [960, 600]] as const) {
      await resize(host, { width, height });
      await sleep(400);
      if (!(await there(host, ".chat__input"))) await host.evaluate(press("button[aria-label^=Chat], .game-menu__chat"));
      const kept = await waitFor("the chat", () => there(host, ".chat__input"), 4000).then(() => host.evaluate<string>(`document.querySelector(".chat__input").value`), () => "(no box)");
      if (kept !== "Half a mess") problem(`Turned to ${width} × ${height}, the message half written is lost: "${kept}"`);
    }
    await host.evaluate(typeInto(".chat__input", ""));
    await closeChat(host);

    // A trade in a real online game, at every size: its boxes and buttons can be used, none under another. And it stays when the tablet is turned.
    const trading = await (async () => {
      // At the end of a turn it trades instead of ending it: the bots take their time, and two turns of theirs can last most of a minute.
      for (const stop = Date.now() + 90_000; Date.now() < stop; await sleep(200)) {
        for (const page of [host, guest]) {
          if (await there(page, ".deal .deal__cash-box")) return page;
          const done = await page.evaluate<boolean>(`/End turn/.test(document.querySelector(".action-bar")?.textContent ?? "")`);
          if (!done || !(await page.evaluate<boolean>(press(".player__trade")))) await page.evaluate(PLAY_STEP);
        }
      }
      return null;
    })();
    if (!trading) problem("Online on a tablet, the trade window never opened");
    else {
      await trading.send("Page.bringToFront");
      // This tab was behind the other one: it may be told what it missed.
      await sleep(1000);
      await trading.evaluate(press(".sheet__close"));
      await trading.evaluate(typeInto(".deal__cash-box input", "70"));
      for (const size of [...TABLET_SIZES, ...MORE_SIZES.map(([width, height]) => ({ width, height }))]) {
        await resize(trading, size);
        await sleep(300);
        const what = `A trade online, ${typeof size === "string" ? size : `${size.width} × ${size.height}`}`;
        await layout(trading, what);
        const wide = await trading.evaluate<number>(`document.querySelector(".deal__cash-box input").getBoundingClientRect().width`);
        if (wide < 44) problem(`${what}: the box for the cash is ${Math.round(wide)} px wide`);
        for (const selector of [".deal__cash-box input", ".deal__step:first-child", ".deal__step:last-child", ".deal__half:last-child .deal__cash-box input", ".deal__half:last-child .deal__step:last-child", ".deal__button--gold"]) {
          const where = await trading.evaluate<string>(inSight(selector));
          if (where) problem(`${what}: ${selector} can't be pressed (${where})`);
        }
        const over = await trading.evaluate<string[]>(overlaps(".deal"));
        if (over.length > 0) problem(`${what}: buttons of the trade lie over others: ${over.slice(0, 4).join("; ")}`);
        const cash = await trading.evaluate<string>(`document.querySelector(".deal__cash-box input").value`);
        if (cash !== "70") problem(`${what}: the cash typed in is lost ("${cash}")`);
      }
      // The keyboard up while the cash is typed: its box is in sight, and nothing lies over anything.
      for (const [width, height, short] of [[1180, 820, 450], [962, 601, 300]] as const) {
        await resize(trading, { width, height });
        await sleep(300);
        await trading.evaluate(`document.querySelector(".deal__cash-box input").focus()`);
        await resize(trading, { width, height: short });
        await sleep(300);
        const where = await trading.evaluate<string>(inSight(".deal__cash-box input"));
        const over = await trading.evaluate<string[]>(overlaps(".deal"));
        if (where || over.length > 0) problem(`The keyboard up over a trade at ${width} × ${short}: ${where ? `the cash box can't be seen (${where})` : `buttons lie over others: ${over.slice(0, 4).join("; ")}`}`);
        await resize(trading, { width, height });
        await trading.evaluate(`document.activeElement.blur()`);
      }
      for (const [width, height] of [[960, 600], [600, 960], [960, 600]] as const) {
        await resize(trading, { width, height });
        await sleep(400);
        const cash = await trading.evaluate<string>(`document.querySelector(".deal__cash-box input")?.value ?? "(no window)"`);
        if (cash !== "70") problem(`Turned to ${width} × ${height}, the trade half made is lost: ${cash}`);
      }
      await trading.screenshot("tablet-trade");
      // Their offer opens by itself on the other tablet, whose player is writing in the chat: they go on writing.
      const [writer, name] = trading === host ? [guest, "Uma B"] : [host, "Tia"];
      await resize(trading, "tablet upright");
      await resize(writer, "tablet upright");
      await writer.send("Page.bringToFront");
      await sleep(1000);
      await writer.evaluate(press(".sheet__close"));
      await trading.evaluate(press(".deal .card-close"));
      await sleep(300);
      await trading.evaluate(`document.querySelector('.player__trade[aria-label="Trade with ${name}"]').click()`);
      await waitFor("the trade with the other tablet", () => there(trading, ".deal .deal__cash-box"), 5000);
      await trading.evaluate(typeInto(".deal__cash-box input", "70"));
      await writer.evaluate(`document.querySelector(".chat__input").focus()`);
      await writer.evaluate(typeInto(".chat__input", "Half a mess"));
      await trading.evaluate(press(".deal__button--gold", "Send offer"));
      if (!(await waitFor("the offer", () => there(writer, "#offer-title"), 15_000).then(() => true, () => false))) problem("An offer sent to a tablet never opened there");
      else {
        await sleep(300);
        const at = await writer.evaluate<string>(`document.activeElement?.matches(".chat__input") ? document.activeElement.value : "(" + (document.activeElement?.className || document.activeElement?.tagName) + ")"`);
        if (at !== "Half a mess") problem(`An offer that opened while its player wrote in the chat took the keyboard: ${at}`);
      }
    }
    log("  tablet: two tablets and two bots played online; at 16 sizes, in the live chat or not, the page fits and the messages can be read; the keyboard changes nothing");
    await host.screenshot("tablet-online");
  } finally {
    for (const page of [...tabs.keys()]) await shut(page);
  }
}
