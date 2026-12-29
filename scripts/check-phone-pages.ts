/**
 * The pages outside a game on a phone (13.3): part of `npm run check:browser -- --phone`. At the three phone sizes it looks
 * at the home page (a new room, a code, public rooms, no internet, the server waking), the messages (a room that isn't there, a
 * full one, a server that never answers, a crash), the loading page and its game, the privacy policy and the terms, the setup page
 * with six players and the results of a long game: every button 44 × 44 px or more, nothing cut off at the side, and what each
 * page is for on the screen without scrolling. Then it goes the whole way as a player would: home page, setup, a game, results.
 * Not here: "a new version is out" (needs two versions of the server) and what the app alone shows.
 */
import { OFFERED_THEMES } from "../shared/src/themes.js";
import { LOADING_TIPS } from "../client/src/loading/loadingTips.js";
import { DOWN_AFTER_MS } from "../client/src/game/problems.js";
import { agree, createRoom, Devtools, HOME_NAME, INVITE_NAME, INVITE_WATCH, openHomePart, PLAY_STEP, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS } from "./phoneScenarios.js";
import { OVERLAPS, SIZES, SIZE_NAMES, WITH_KEYBOARD, auditSizes as auditThree, inSight as seenAt, resize, settle, type Insets, type Size, type SizeName } from "./phoneTools.js";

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
/** Whether the whole of a button can be seen and hit where it stands, with nothing scrolled (`clientHeight`: see AUDIT). */
const inSight = (selector: string, text: string) => `(() => {
  const el = ${FIND(selector, text)};
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const hits = (x, y) => el.contains(document.elementFromPoint(x, y));
  const middle = r.left + r.width / 2;
  return r.top >= 0 && r.bottom <= document.documentElement.clientHeight && hits(middle, r.top + 4) && hits(middle, r.bottom - 4);
})()`;

const LONGEST_TIP = LOADING_TIPS.reduce((longest, tip) => (tip.length > longest.length ? tip : longest));
/** Where the page keeps the best cash of "Lap the block" (loading/LapTheBlock.tsx). */
const BEST_KEY = "boardGame.lapBest";
/** Phones still in use that are smaller than the three every page is looked at on. */
const SMALLER = { "375 × 667": { width: 375, height: 667 }, "667 × 375": { width: 667, height: 375 } } as const;
/** What the browser's own bars leave of a phone: a page may scroll there for its second part, never for what it is for. */
const WITH_BARS = {
  "360 × 560": { width: 360, height: 560 },
  "375 × 553": { width: 375, height: 553 },
  "390 × 664": { width: 390, height: 664 },
  "844 × 331": { width: 844, height: 331 },
} as const;
/** A phone with a notch, and a line at the bottom (an iPhone 17's numbers, as `checkNotch` in check-browser.ts has them). */
const NOTCH = {
  "with a notch": { width: 393, height: 852, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
  "with a notch, sideways": { width: 852, height: 393, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
} as const;
const WHOLE_SCREENS = SIZE_NAMES.map((name): [string, Size] => [name, SIZES[name]]).concat(Object.entries({ ...SMALLER, ...NOTCH }));
const ALL_SIZES = WHOLE_SCREENS.concat(Object.entries(WITH_BARS));
/** The words and buttons that are behind the notch or the line at the bottom: above the first of the page, below its last, or at its sides. */
const BEHIND = ({ top, right, bottom, left }: Insets) => `(() => {
  // (The home page scrolls in a frame of its own.)
  const page = document.querySelector(".home__page") ?? document.scrollingElement;
  const { clientWidth: wide, clientHeight: high } = document.documentElement;
  const found = new Set();
  const look = (ends) => {
    for (const el of document.querySelectorAll("main :is(h1, h2, p, li, td, th, dt, dd, button, a, input, label, text)")) {
      const seen = getComputedStyle(el);
      if (seen.visibility === "hidden" || el.closest(".lap__board, details:not([open]) > :not(summary), [aria-hidden=true]")) continue;
      const { top, bottom, left, right } = el.getBoundingClientRect();
      const box = { top, bottom, left, right };
      // A line of words is as wide as its words, not as its box (words only a screen reader gets are as wide as nothing).
      const unseen = [...el.children].some((child) => getComputedStyle(child).clipPath.startsWith("inset(50%"));
      if (!el.matches("button, input") && !unseen) { const words = document.createRange(); words.selectNodeContents(el); const line = words.getBoundingClientRect(); box.left = line.left; box.right = line.right; }
      // What a part that scrolls by itself doesn't show now is behind nothing.
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowY === "visible") continue;
        const frame = up.getBoundingClientRect();
        box.top = Math.max(box.top, frame.top); box.bottom = Math.min(box.bottom, frame.bottom); box.left = Math.max(box.left, frame.left); box.right = Math.min(box.right, frame.right);
      }
      if (box.right - box.left < 2 || box.bottom - box.top < 2) continue;
      const hidden = box.left < ${left} - 1 || box.right > wide - ${right} + 1 || (ends === "top" && box.top < ${top} - 1) || (ends === "bottom" && box.bottom > high - ${bottom} + 1);
      if (hidden) found.add((el.textContent || el.tagName).trim().slice(0, 30));
    }
  };
  page.scrollTop = 0;
  look("top");
  // Only a page that is all there: what is still below it can be scrolled to, also in a part that scrolls by itself (a room's seats and rows).
  const scrolled = [page, ...document.querySelectorAll("main, main *")].filter((el) => el === page || (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)).map((el) => [el, el.scrollTop]);
  for (const [el] of scrolled) el.scrollTop = el.scrollHeight;
  look("bottom");
  for (const [el, at] of scrolled) el.scrollTop = el === page ? 0 : at;
  return [...found];
})()`;
/** A socket that never answers. */
const NO_SERVER = `window.WebSocket = class { addEventListener() {} removeEventListener() {} close() {} send() {} };`;
/** Holds back the page's two-minute timer, after which it says that the server can't be reached; `window.twoMinutesLater()` runs it. */
const HOLD_TWO_MINUTES = `{ const later = window.setTimeout; window.setTimeout = (run, ms, ...rest) => (ms === ${DOWN_AFTER_MS} ? ((window.twoMinutesLater = run), 0) : later(run, ms, ...rest)); }`;
/** What the waiting game says at its longest is over this many letters. */
const LONG_WORDS = 45;
/**
 * Plays "Lap the block" for `rolls` rolls, and on until it has said something long (what is rolled is by chance: other parts
 * of the page take from the same numbers), and gives the most the page was ever taller than the screen, with
 * what it said then. With "less motion" on, a roll takes no time.
 */
const PLAY_LAP = (rolls: number) => `(async () => {
  let seed = 11;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const worst = { over: 0, said: "", longest: "", best: false };
  for (let i = 0; i < ${rolls} || (worst.longest.length < ${LONG_WORDS} && i < ${rolls * 5}); i++) {
    const button = document.querySelector(".lap__roll");
    button.click();
    for (let wait = 0; wait < 200; wait++) { await new Promise((next) => setTimeout(next, 5)); if (!button.disabled) break; }
    const said = document.querySelector(".lap__message").textContent;
    if (said.length > worst.longest.length) worst.longest = said;
    worst.best ||= !!document.querySelector(".lap__new");
    const page = document.documentElement;
    const over = page.scrollHeight - page.clientHeight;
    if (over > worst.over) Object.assign(worst, { over, said });
  }
  return worst;
})()`;

export async function phonePages(ctx: PhonePagesContext): Promise<void> {
  const { problem, log, site } = ctx;
  const tabs = new Map<Devtools, string>();

  /** `before` runs in the page before the game's own code. `crash`: the page is meant to break, so its errors are no problem. */
  async function open(what: string, url: string, before = "", crash = false): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.set(page, target.id);
    page.listeners.push((method, params) => {
      if (crash) return;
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
  /** Every page: what a thumb needs at the three sizes, and nothing behind a notch. */
  const auditSizes = async (page: Devtools, what: string, back: SizeName, say: (message: string) => void) => {
    await auditThree(page, what, back, say);
    for (const [name, size] of Object.entries(NOTCH)) {
      await resize(page, size);
      await settle(page);
      const behind = await page.evaluate<string[]>(BEHIND(size.insets));
      if (behind.length > 0) say(`${what}, ${name}: behind the notch, or the line at the bottom: ${behind.slice(0, 6).join("; ")}`);
    }
    await resize(page, back);
  };
  /** Each of these can be used at once, at every size: nothing has to be scrolled to. */
  const sees = async (page: Devtools, what: string, wanted: ReadonlyArray<readonly [selector: string, text: string]>, sizes = ALL_SIZES) => {
    for (const [name, size] of sizes) {
      await resize(page, size);
      await settle(page);
      for (const [selector, text] of wanted) if (!(await page.evaluate<boolean>(inSight(selector, text)))) problem(`${what}, ${name}: "${text}" can't be reached without scrolling`);
    }
    await resize(page, "phone");
  };
  const still = async (page: Devtools, what: string) => {
    for (const [name, size] of ALL_SIZES) {
      await resize(page, size);
      await settle(page);
      const [high, room] = await page.evaluate<[number, number]>(`[document.documentElement.scrollHeight, document.documentElement.clientHeight]`);
      if (high > room + 1) problem(`${what}, ${name}: the page scrolls (${high} px on ${room})`);
    }
    await resize(page, "phone");
  };
  /** The home page or the invite page (it scrolls in a frame of its own, when a message or the keyboard leaves too little room): everything on one screen, and nothing over anything else. */
  const oneScreen = async (page: Devtools, what: string) => {
    for (const [name, size] of ALL_SIZES) {
      await resize(page, size);
      await settle(page);
      const { over, on } = await page.evaluate<{ over: number; on: string[] }>(`(() => {
        const page = document.querySelector(".home__page");
        const parts = [...document.querySelectorAll(".home__logo img, .home__invited, .home__name, .home button, .home a")].filter((el) => !el.closest(".home__rooms") && el.getClientRects().length > 0);
        const on = [];
        for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) {
          const [p, q] = [a, b].map((el) => el.getBoundingClientRect());
          if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) on.push([a, b].map((el) => (el.textContent || el.getAttribute("aria-label") || el.className || "the title").trim()).join(" and "));
        }
        return { over: page.scrollHeight - page.clientHeight, on };
      })()`);
      if (over > 1) problem(`${what}, ${name}: ${over} px of it are below the screen`);
      if (on.length > 0) problem(`${what}, ${name}: these lie over each other: ${on.slice(0, 4).join("; ")}`);
    }
    await resize(page, "phone");
  };
  const accept = async (page: Devtools) => {
    await waitFor("the terms, or no more home page", async () => (await there(page, ".terms")) || !(await there(page, ".home")), 10_000);
    if (!(await there(page, ".terms"))) return;
    await agree(page);
  };

  try {
    // ---- The home page, and a public room on its list ----
    const page = await open("The home page", "/");
    await home(page);
    await auditSizes(page, "The home page", "phone", problem);
    await sees(page, "The home page", [[".home__play", "Quick Play"], [".home__pair button", "Create Room"], [".home__pair button", "Join by Code"], [".home__link", "Browse public rooms"], [".home__local", "Play on one screen"], [".home__how", "How to play"], [".legal-links a", "Privacy"]]);
    await oneScreen(page, "The home page");

    // What opens in the place of its buttons, and closes with its own button, Escape or the phone's Back: the keyboard goes along.
    const PARTS = [
      ["create", "A new room", [[".home__create", "Create Room"], [".segments button", "6"], [".segments button", "Anyone"]], `document.querySelector(".home__back").click()`],
      ["code", "A room by its code", [[".home__watch", "Just watch"]], `window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`],
      ["rooms", "The public rooms", [[".home__quiet", "Back"]], `history.back()`],
      ["how", "How to play", [[".home__steps", "Win"], [".home__red", "Got it"]], `document.querySelector("[data-first]").click()`],
    ] as const;
    for (const [part, what, wanted, close] of PARTS) {
      await openHomePart(page, part);
      if (!(await page.evaluate<boolean>(`document.activeElement.closest(".home__part") !== null`))) problem(`${what}: the keyboard isn't in what opened`);
      await auditSizes(page, what, "phone", problem);
      await sees(page, what, wanted);
      await oneScreen(page, what);
      await page.evaluate(close);
      await waitFor(`${what} to close`, () => there(page, ".home__play"), 5000);
      await sleep(100);
      if ((await page.evaluate<string>(`document.activeElement.dataset.opens ?? ""`)) !== part) problem(`${what}: closed, the keyboard isn't on the button that opened it`);
    }

    // A phone gets smaller pictures, and upright a sky of its own, also with its keyboard up; sideways the wide one (13.7).
    for (const [size, sky] of [[{ width: 390, height: 844 }, "sky-phone"], [{ width: 390, height: 430 }, "sky-phone"], [{ width: 667, height: 375 }, "sky"], [{ width: 568, height: 320 }, "sky"]] as const) {
      await resize(page, size);
      const wanted = `${sky} board-phone keymask-phone regent-phone`;
      const pictures = () => page.evaluate<string>(`[...document.querySelectorAll(".home__sky, .home__table, .home__hero img")].map((el) => el.currentSrc.split("/").pop().replace(/-[^-]{8}\\.avif$/, "")).join(" ")`);
      await waitFor("the pictures", async () => (await pictures()) === wanted, 4000).catch(async () => problem(`At ${size.width} × ${size.height} the home page shows ${await pictures()}, not ${wanted}`));
      await waitFor("the pictures to appear", () => page.evaluate<boolean>(`[...document.querySelectorAll(".home__scene img")].every((el) => el.naturalWidth > 0 && getComputedStyle(el).opacity === "1")`), 4000).catch(() => problem(`At ${size.width} × ${size.height} not every picture of the home page appears`));
    }
    // The keyboard is up: what is being typed stays in sight, with the button that comes next, and nothing over them.
    const typing = async (page: Devtools, box: string, next: string, what: string) => {
      await page.evaluate(`document.querySelector(${JSON.stringify(box)}).focus()`);
      for (const [size, name] of [[{ width: 360, height: 330 }, "upright"], [{ width: 390, height: 430 }, "upright, larger"], [{ width: 844, height: 200 }, "sideways"]] as const) {
        await resize(page, size);
        await settle(page);
        const seen = await page.evaluate<{ out: string[]; covered: boolean }>(`(() => {
          const high = document.documentElement.clientHeight;
          const at = (part) => document.querySelector(part).getBoundingClientRect();
          const out = [${JSON.stringify(box)}, ${JSON.stringify(next)}].filter((part) => at(part).top < 0 || at(part).bottom > high);
          const covered = [...document.querySelectorAll(".home__corner > *")].some((icon) => [".home__logo img", ".home__name"].some((part) => { const [a, b] = [icon.getBoundingClientRect(), at(part)]; return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }));
          return { out, covered };
        })()`);
        if (seen.out.length > 0) problem(`${what} with the keyboard up, ${name}: out of sight: ${seen.out.join(", ")}`);
        if (seen.covered) problem(`${what} with the keyboard up, ${name}: the links in the corners lie over the title or the name`);
      }
      await resize(page, "phone");
    };
    await typing(page, HOME_NAME, ".home__play", "The home page");
    await openHomePart(page, "code");
    await typing(page, ".home__code", ".home__code", "A room by its code");
    // A whole invite link, pasted: its room's code.
    await page.evaluate(typeInto(".home__code", "Play with me: https://example.com/room/abcdef "));
    const pasted = await page.evaluate<string>(`document.querySelector(".home__code").value`);
    if (pasted !== "ABCDEF") problem(`A room by its code: an invite link pasted there gives "${pasted}"`);
    await page.evaluate(`document.querySelector(".home__back").click()`);
    await waitFor("the home page's own buttons", () => there(page, ".home__play"), 5000);
    // Quick Play with no name: why it doesn't is said where it can be seen, also sideways, where the page scrolls then.
    for (const [name, size] of ALL_SIZES) {
      await resize(page, size);
      await page.evaluate(typeInto(HOME_NAME, name === "phone" ? "" : " "));
      await page.evaluate(`document.querySelector(".home__play").click()`);
      await waitFor("the terms or the reason", async () => (await there(page, ".terms")) || (await there(page, ".home__notes .error")), 5000).catch(() => undefined);
      if (await there(page, ".terms")) await agree(page);
      const said = await waitFor("the reason", () => there(page, ".home__notes .error"), 5000).then(() => true, () => false);
      await settle(page);
      const where = said ? await page.evaluate<string>(seenAt(".home__notes .error")) : "it says nothing";
      if (where) problem(`The home page, ${name}: Quick Play with no name, and the reason can't be seen (${where})`);
      // Said once more at the next size.
      await page.send("Page.reload");
      await sleep(300);
      await home(page);
    }
    await resize(page, "phone");

    const host = await open("A public room's host", "/");
    await home(host);
    await host.evaluate(typeInto(HOME_NAME, "Maximilian Long Nm"));
    await createRoom(host, { anyone: true });
    await accept(host);
    await waitFor("the public room", () => there(host, ".room .room-code"));
    await page.send("Page.bringToFront");
    // The host picks a board (the last one offered), and the list says which.
    const board = OFFERED_THEMES.at(-1)!;
    await host.evaluate(press(".room__row", "Board theme"));
    await waitFor("the boards to pick from", () => there(host, ".room-theme input"));
    await host.evaluate(`document.querySelector('.room-theme input[value="${board.id}"]').click()`);
    await openHomePart(page, "rooms");
    await waitFor("the public room on the list", () => there(page, ".home__room"), 20_000);
    await waitFor(`the list to say ${board.name}`, () => page.evaluate<boolean>(`document.querySelector(".home__room .home__theme")?.textContent === ${JSON.stringify(`${board.name} board`)}`), 10_000).catch((error: Error) => problem(error.message));
    await auditSizes(page, "The public rooms with a room", "phone", problem);
    await sees(page, "The public rooms with a room", [[".home__enter", "Join"], [".home__quiet", "Back"]]);
    await page.evaluate(`history.back()`);
    await waitFor("the public rooms to close", () => there(page, ".home__play"), 5000);
    await shut(host);

    // ---- No internet ----
    await page.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    if (await waitFor("the offline note", () => there(page, ".connectivity-note--offline"), 8000).then(() => true, () => false)) {
      await auditSizes(page, "The home page with no internet", "phone", problem);
      await sees(page, "The home page with no internet", [[".home__local", "Play on one screen"], [".home__play", "Quick Play"]]);
    } else problem("With no internet the home page doesn't say so");
    await shut(page);
    log("  phone pages: the home page fits, with each part open, a public room, the keyboard and no internet");

    // ---- A room for six, where each open seat has its buttons ----
    const six = await open("A room for six", "/");
    await home(six);
    await six.evaluate(typeInto(HOME_NAME, "Maximilian Long Nm"));
    await createRoom(six, { players: 6 });
    await accept(six);
    await waitFor("the room for six", () => there(six, ".room .room-code"));
    await auditSizes(six, "A room for six", "phone", problem);
    for (const [name, size] of ALL_SIZES) {
      await resize(six, size);
      await settle(six);
      const over = await six.evaluate<string[]>(OVERLAPS);
      // What scrolls passes under the foot, where Start is.
      const wrong = over.filter((pair) => !/Waiting for|Start game/.test(pair));
      if (wrong.length > 0) problem(`A room for six, ${name}: buttons lie over each other: ${wrong.slice(0, 5).join("; ")}`);
    }
    await shut(six);
    log("  phone pages: Quick Play with no name says why, and a room for six has room for its buttons");

    // ---- A room that isn't there ----
    const lost = await open("Room not found", "/room/ZZZZZZ");
    await waitFor("the invite page", () => there(lost, `${INVITE_WATCH}:enabled`), 20_000);
    await auditSizes(lost, "The invite page", "phone", problem);
    await sees(lost, "The invite page", [[".home__invited", "ZZZZZZ"], [".home__join", "Join Room"], [".home__watch", "Just watch"], [".home__to-home", "Home page"], [".legal-links a", "Privacy"]]);
    await oneScreen(lost, "The invite page");
    await typing(lost, INVITE_NAME, ".home__join", "The invite page");
    // The invite page says which room, and with the keyboard up there is room to type a name.
    await resize(lost, { width: 1280, height: 650 });
    await settle(lost);
    const onLaptop = await lost.evaluate<string>(seenAt(".room-code"));
    if (onLaptop) problem(`The invite page on a small laptop doesn't say which room (${onLaptop})`);
    await resize(lost, "phone");
    await lost.evaluate(`document.querySelector("${INVITE_NAME}").focus()`);
    for (const [name, size] of [...WITH_KEYBOARD, ["sideways", { width: 844, height: 200 }], ["on a small phone, sideways", { width: 640, height: 175 }]] as const) {
      await resize(lost, size);
      await settle(lost);
      const wide = await lost.evaluate<number>(`document.activeElement.getBoundingClientRect().width`);
      const where = await lost.evaluate<string>(seenAt(INVITE_NAME));
      const room = await lost.evaluate<string>(seenAt(".home__invited .room-code"));
      if (room) problem(`The invite page with the keyboard up, ${name}: it doesn't say which room (${room})`);
      if (where || wide < 150) problem(`The invite page with the keyboard up, ${name}: the name box is ${Math.round(wide)} px wide${where && `, and can't be seen (${where})`}`);
    }
    await resize(lost, "phone");
    // The policy, read from here, leads back here.
    await lost.evaluate(press(".legal-links a", "Privacy"));
    await waitFor("the policy", () => there(lost, ".legal-page"), 5000);
    await lost.evaluate(press(".legal-links a", "Terms of use"));
    await waitFor("the terms", () => lost.evaluate<boolean>(`location.pathname === "/terms"`), 5000);
    await lost.evaluate(press(".legal-page__back"));
    await waitFor("the invite page after the policy", () => there(lost, INVITE_NAME), 5000).catch(() => problem("Back from the policy and the terms doesn't lead to the invite they were opened from"));
    if (!(await there(lost, INVITE_NAME))) await lost.send("Page.navigate", { url: `${site}/room/ZZZZZZ` });
    await lost.evaluate(typeInto(INVITE_NAME, "Uma"));
    await waitFor("Join Room", () => lost.evaluate<boolean>(press("button", "Join Room")));
    await accept(lost);
    await waitFor("Room not found", () => there(lost, ".problem__ways button"), 10_000);
    await auditSizes(lost, "Room not found", "phone", problem);
    await sees(lost, "Room not found", [[".problem__ways button", "Go to the home page"]]);
    await still(lost, "Room not found");
    await lost.evaluate(press(".problem__ways button", "Go to the home page"));
    await waitFor("the home page after Room not found", () => there(lost, ".home__play"), 5000);

    // ---- A full room ----
    await home(lost);
    await lost.evaluate(typeInto(HOME_NAME, "Hana"));
    await createRoom(lost, { players: 2 });
    await waitFor("the room for two", () => there(lost, ".room .room-code"));
    const two = await lost.evaluate<string>(`location.pathname`);
    const arrive = async (what: string, name: string) => {
      const page = await open(what, two);
      await waitFor("the invite page", () => there(page, INVITE_NAME), 20_000);
      await page.evaluate(typeInto(INVITE_NAME, name));
      await waitFor("Join Room", () => page.evaluate<boolean>(press("button", "Join Room")));
      return page;
    };
    const second = await arrive("The second player", "Ben");
    await waitFor("the second player in the room", () => there(second, ".room .room-code"));
    const third = await arrive("A full room", "Cleo");
    await waitFor("the full room", () => there(third, ".problem__ways button"), 10_000);
    await auditSizes(third, "A full room", "phone", problem);
    await sees(third, "A full room", [[".problem__ways button", "Watch the game"], [".problem__ways button", "Go to the home page"]]);
    await still(third, "A full room");
    await shut(third);
    await shut(second);
    await lost.send("Page.bringToFront");

    // ---- Getting back into a room whose server doesn't answer: the loading page ----
    await lost.send("Page.addScriptToEvaluateOnNewDocument", { source: NO_SERVER });
    await lost.send("Page.reload");
    await waitFor("the loading page", () => there(lost, ".loading-page .lap"), 20_000);
    // Its tip is one of many, by chance, and another one after a while: the longest is what must fit.
    await lost.evaluate(`setInterval(() => { const tip = document.querySelector(".loading__tip"); const words = ${JSON.stringify(LONGEST_TIP)}; if (tip && !tip.textContent.includes(words)) tip.lastChild.data = " " + words; }, 20)`);
    await auditSizes(lost, "The loading page", "phone", problem);
    await sees(lost, "The loading page", [[".lap__side button", "Roll"]]);
    await still(lost, "The loading page");
    // Its game played for a while: no message, and no new best, makes the page taller than the screen.
    await lost.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    for (const [name, size] of ALL_SIZES) {
      await lost.evaluate(`localStorage.removeItem(${JSON.stringify(BEST_KEY)})`);
      await resize(lost, size);
      await settle(lost);
      const lap = await lost.evaluate<{ over: number; said: string; longest: string; best: boolean }>(PLAY_LAP(35));
      if (lap.over > 1) problem(`The loading page, ${name}: its game pushes the page ${lap.over} px past the screen ("${lap.said}")`);
      if (lap.longest.length < LONG_WORDS) problem(`The loading page, ${name}: 175 rolls never said anything long ("${lap.longest}")`);
      if (name === "phone" && !lap.best) problem("The loading page: 35 rolls never made a new best");
    }
    await shut(lost);
    log("  phone pages: a room not found, a full one and the loading page fit on one screen, its game too");

    // ---- A server that never answers: the home page while it may be waking, then the message ----
    const down = await open("A server that never answers", "/", NO_SERVER + HOLD_TWO_MINUTES);
    await waitFor("the home page while the server wakes", () => there(down, ".home .loading"), 20_000);
    await auditSizes(down, "The home page while the server wakes", "phone", problem);
    await sees(down, "The home page while the server wakes", [[".home__local", "Play on one screen"], [".home__play", "Quick Play"]]);
    await down.evaluate(`window.twoMinutesLater()`);
    await waitFor("the server can't be reached", () => there(down, ".problem__ways button"), 5000);
    await auditSizes(down, "The server can't be reached", "phone", problem);
    await sees(down, "The server can't be reached", [[".problem__ways button", "Try again"], [".link-button", "Play on one screen"]]);
    await still(down, "The server can't be reached");
    await shut(down);

    // ---- A page that broke: a saved game whose player is empty ----
    const broken = JSON.parse(SCENARIOS.crowd());
    broken.state.players = [{}];
    const crash = await open("A page that broke", "/local?seed=scenario", `localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(JSON.stringify(broken))});`, true);
    await waitFor("the crash page", () => there(crash, ".problem__ways a"), 20_000);
    await auditSizes(crash, "The crash page", "phone", problem);
    await sees(crash, "The crash page", [[".problem__ways button", "Reload"], [".problem__ways a", "Go to the home page"]]);
    await still(crash, "The crash page");
    await crash.evaluate(`localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY)})`);
    await shut(crash);

    // ---- The two pages to read ----
    for (const [url, what] of [["/privacy", "The privacy policy"], ["/terms", "The terms of use"]] as const) {
      const page = await open(what, url);
      await waitFor(what, () => there(page, ".legal-page .legal h2"), 20_000);
      await auditSizes(page, what, "phone", problem);
      await shut(page);
    }
    log("  phone pages: the server that never answers, the crash page, the privacy policy and the terms fit");

    // ---- The results of a long game ----
    const long = await open("The results of a long game", "/local?seed=scenario", `localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS.finished())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")});`);
    await waitFor("the results of a long game", () => there(long, ".results"), 20_000);
    await auditSizes(long, "The results of a long game", "phone", problem);
    await sees(long, "The results of a long game", [[".results__again", "Play again"], [".results__button", "Change players"], [".results__button", "Look at the board"]]);
    for (const [size, given] of [...ALL_SIZES, ["568 × 320", { width: 568, height: 320 }]] as const) {
      await resize(long, given);
      await settle(long);
      const seen = await long.evaluate<{ words: number; high: number; screen: number; cut: boolean; past: string[]; bare: string[] }>(`(() => {
        const plot = document.querySelector(".graph__plot");
        const box = plot.getBoundingClientRect();
        const table = document.querySelector(".results__scroll");
        const shown = (el) => el.getClientRects().length > 0;
        const past = [...document.querySelectorAll(".results__place, .graph__legend li, .results__table th[scope=row]")].filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > el.closest(".results__card").getBoundingClientRect().right).map((el) => el.textContent.slice(0, 24));
        // Where the table's heading row is hidden, each number says itself what it is.
        const headless = document.querySelector(".results__table thead").getBoundingClientRect().height < 5;
        const bare = headless ? [...document.querySelectorAll(".results__table td[data-label]")].filter((el) => shown(el) && !getComputedStyle(el, "::before").content.includes("data-label") && !getComputedStyle(el, "::before").content.includes(el.dataset.label)).map((el) => el.dataset.label) : [];
        return { words: (12 * box.width) / plot.viewBox.baseVal.width, high: Math.round(box.height), screen: document.documentElement.clientHeight, cut: table.scrollWidth > table.clientWidth + 1, past, bare: [...new Set(bare)] };
      })()`);
      if (seen.words < 10) problem(`The results of a long game, ${size}: the graph's words are ${seen.words.toFixed(1)} px high`);
      if (seen.high > seen.screen) problem(`The results of a long game, ${size}: the graph is ${seen.high} px high on a screen of ${seen.screen}`);
      if (seen.cut) problem(`The results of a long game, ${size}: the money table is wider than the screen`);
      if (seen.past.length > 0) problem(`The results of a long game, ${size}: a name goes past its side: ${seen.past.join("; ")}`);
      if (seen.bare.length > 0) problem(`The results of a long game, ${size}: numbers in the money table don't say what they are: ${seen.bare.join("; ")}`);
    }
    await shut(long);

    // ---- The results when a computer player wins: its robot mark stands in the middle of the title's words ----
    const robot = await open("A computer player's win", "/local?seed=scenario", `localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS.botWon())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")});`);
    await waitFor("the results", () => there(robot, ".results"), 20_000);
    await auditSizes(robot, "The results when a computer player wins", "phone", problem);
    for (const [name, size] of ALL_SIZES) {
      await resize(robot, size);
      await settle(robot);
      // As many lines as the words need, not a narrow column for the name.
      const lines = await robot.evaluate<number>(`(() => { const words = document.createRange(); words.selectNodeContents(document.querySelector(".results__head h1")); return new Set([...words.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.bottom / 20))).size; })()`);
      if (lines > 3) problem(`The results when a computer player wins, ${name}: its title breaks into ${lines} lines`);
    }
    await shut(robot);

    // ---- The whole way, as a player goes it: home page, setup, a game, the results, and again ----
    const player = await open("From home to the results", "/", `if (!sessionStorage.getItem("fresh")) { sessionStorage.setItem("fresh", "1"); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY)}); }`);
    await waitFor("the home page", () => player.evaluate<boolean>(press(".home__local", "Play on one screen")), 20_000);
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
    // The keyboard is up for a name, the last one too: it can be read as it is typed.
    for (const [name, size] of WITH_KEYBOARD) {
      await resize(player, size);
      for (const row of [0, 5]) {
        await player.evaluate(`{ const box = document.querySelectorAll(".setup__row input:not([type=checkbox])")[${row}]; box.focus(); box.scrollIntoView({ block: "nearest" }); }`);
        await settle(player);
        const box = await player.evaluate<{ wide: number; top: number; bottom: number; high: number; hit: boolean }>(`(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); return { wide: r.width, top: r.top, bottom: r.bottom, high: document.documentElement.clientHeight, hit: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; })()`);
        if (box.wide < 120 || box.top < 0 || box.bottom > box.high || !box.hit) problem(`The setup page with the keyboard up, ${name}: player ${row + 1}'s name box can't be read (${Math.round(box.wide)} px wide, ${Math.round(box.top)} to ${Math.round(box.bottom)} of ${box.high}${box.hit ? "" : ", under something"})`);
      }
    }
    await resize(player, "phone");
    await settle(player);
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
