/**
 * The online part of the phone browser check (13.1): what `npm run check:browser -- --phone` does
 * after its game on one phone. One phone page makes a room, a second phone page joins it by the
 * invite link, they start and play. On the way it checks what a phone needs of these pages:
 *   - nothing to tap is smaller than 44 × 44 px, at a small phone, a phone and a phone sideways;
 *   - no page scrolls sideways, and the waiting room's Start (or its wait) stays on the screen;
 *   - with the keyboard up (the page is made shorter, as Chrome does) the name box and Join the
 *     room are both still on the screen;
 *   - the invite button opens the phone's share sheet, with the room's link;
 *   - once playing, both screens fit without scrolling and show the same money.
 */
import { PLAY_STEP, sleep, waitFor, Devtools } from "./browserTools.js";

export interface PhoneOnlineContext {
  /** Chrome's DevTools port and the game's address. */
  debugPort: number;
  site: string;
  /** Where screenshots go. */
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
  /** How long both phones play (ms). */
  playMs: number;
}

const SIZES = {
  "small phone": { width: 360, height: 640 },
  phone: { width: 390, height: 844 },
  "phone sideways": { width: 844, height: 390 },
} as const;
type SizeName = keyof typeof SIZES;

/** What a tap needs: every button, link and box wide and high enough, and nothing wider than the screen. */
const AUDIT = `(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && r.right > 0 && r.left < innerWidth + 1; };
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.title || el.className || el.tagName).replace(/\\s+/g, " ").trim().slice(0, 30);
  // A checkbox or a radio is tapped by its label (or its row), which is what must be large.
  const target = (el) => (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? el.closest("label") ?? el : el);
  const small = [...new Set([...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab]")].map(target))]
    .filter(shown)
    .map((el) => [el, el.getBoundingClientRect()])
    .filter(([, r]) => r.width < 43.5 || r.height < 43.5)
    .map(([el, r]) => name(el) + " " + Math.round(r.width) + "×" + Math.round(r.height));
  const sideways = document.documentElement.scrollWidth > innerWidth + 1;
  return { small, sideways, width: document.documentElement.scrollWidth, screen: innerWidth };
})()`;

/** The page's own scrolling: a game on a phone is one screen that never scrolls. */
const SCROLLS = `document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1`;

const typeInto = (selector: string, text: string) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

const pressButton = (text: string, within = "body") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}) && !b.disabled && b.offsetParent !== null);
  found?.click();
  return !!found;
})()`;

/** Whether the button (by its words) is wholly on the screen as it is now, without scrolling. */
const buttonOnScreen = (text: string) => `(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}));
  if (!b) return "missing";
  const r = b.getBoundingClientRect();
  return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + innerHeight;
})()`;

const CARDS = `(() => ({
  quiet: !document.querySelector(".action-bar[data-busy], .action-bar .roll-button[disabled]") && !document.querySelector(".dialog-backdrop"),
  cards: [...document.querySelectorAll(".phone-player")].map((el) => [...(el.querySelector(".phone-player__cash")?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim()),
}))()`;

export async function phoneOnline(ctx: PhoneOnlineContext): Promise<void> {
  const { problem, log, site } = ctx;
  const tabs: Array<{ id: string; page: Devtools }> = [];
  /** The guest's network is cut on purpose: a browser reports each failed try to connect. */
  let cutOff = false;

  async function openPhone(name: string, size: SizeName): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.push({ id: target.id, page });
    page.listeners.push((method, params) => {
      if (method === "Runtime.exceptionThrown") problem(`${name}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`${name}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
      if (cutOff && method === "Log.entryAdded" && String(params.entry.text).includes("WebSocket connection to")) return;
      if (method === "Log.entryAdded" && params.entry.level === "error") problem(`${name}: browser error: ${params.entry.text} ${params.entry.url ?? ""}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await resize(page, size);
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    return page;
  }

  const resize = (page: Devtools, size: SizeName | { width: number; height: number }) =>
    page.send("Emulation.setDeviceMetricsOverride", { ...(typeof size === "string" ? SIZES[size] : size), deviceScaleFactor: 2, mobile: true });

  /** A real tap on a part of the page that does nothing: the browser then lets the page buzz, as it does for a player who has tapped. */
  const tapSomewhere = async (page: Devtools): Promise<void> => {
    await page.send("Page.bringToFront");
    for (const type of ["touchStart", "touchEnd"]) await page.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchStart" ? [{ x: 8, y: 8 }] : [] });
  };

  /** Looks at the page at each size, for taps and sideways scrolling; leaves it at `back`. */
  async function auditSizes(page: Devtools, what: string, back: SizeName): Promise<void> {
    for (const size of Object.keys(SIZES) as SizeName[]) {
      await resize(page, size);
      await sleep(500);
      const seen = await page.evaluate<{ small: string[]; sideways: boolean; width: number; screen: number }>(AUDIT);
      if (seen.small.length > 0) problem(`${what}, ${size}: too small to tap (under 44 × 44): ${seen.small.join("; ")}`);
      if (seen.sideways) problem(`${what}, ${size}: the page is ${seen.width} px wide on a ${seen.screen} px screen`);
    }
    await resize(page, back);
    await sleep(300);
  }

  try {
    // ---- The host makes a room ----
    const host = await openPhone("Phone host", "phone");
    await host.send("Page.navigate", { url: `${site}/` });
    await waitFor("the home page on the host's phone", () => host.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`));
    await host.evaluate(typeInto(".home__start input", "Pia"));
    await host.evaluate(pressButton("Create a room"));
    await waitFor("the terms", () => host.evaluate<boolean>(`!!document.querySelector(".terms")`));
    await auditSizes(host, "The terms", "phone");
    await host.evaluate(`document.querySelector(".terms__agree input").click()`);
    await waitFor("Accept and play", () => host.evaluate<boolean>(pressButton("Accept and play", ".terms")));
    await waitFor("the host's waiting room", () => host.evaluate<boolean>(`!!document.querySelector(".room .room-code")`));
    const code = (await host.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
    await sleep(800);
    await auditSizes(host, "The host's waiting room", "phone");
    // The rows that open sheets: each sheet is audited too, at every size.
    for (const [row, sheet] of [["Board theme", "board theme"], ["House rules", "house rules"], ["Room chat", "room chat"]] as const) {
      await host.evaluate(`[...document.querySelectorAll(".room__row")].find((el) => el.textContent.includes(${JSON.stringify(row)}))?.click()`);
      await waitFor(`the ${sheet} sheet`, () => host.evaluate<boolean>(`!!document.querySelector(".sheet")`));
      await auditSizes(host, `The ${sheet} sheet (host)`, "phone");
      await host.evaluate(`document.querySelector(".sheet__close").click()`);
      await waitFor(`the ${sheet} sheet to close`, async () => !(await host.evaluate<boolean>(`!!document.querySelector(".sheet")`)));
    }
    for (const size of Object.keys(SIZES) as SizeName[]) {
      await resize(host, size);
      await sleep(400);
      // Start (or the wait for players) is the way on: it must be on the screen, not below it.
      const way = await host.evaluate<string>(`(() => { const el = document.querySelector(".room__start"); if (!el) return "missing"; const r = el.getBoundingClientRect(); return r.bottom <= innerHeight + 0.5 && r.top >= 0 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + innerHeight; })()`);
      if (way !== "yes") problem(`The host's waiting room, ${size}: the Start button is not on the screen (${way})`);
    }
    await resize(host, "phone");

    // ---- The invite button opens the phone's share sheet with the room's link ----
    await host.evaluate(`window.__shared = []; Object.defineProperty(navigator, "share", { configurable: true, value: (data) => { window.__shared.push(data); return Promise.resolve(); } });`);
    await host.evaluate(`document.querySelector(".invite--top .invite__copy").click()`);
    await sleep(400);
    const shared = await host.evaluate<Array<{ url: string }>>(`window.__shared`);
    if (shared.length !== 1 || !shared[0]!.url.endsWith(`/room/${code}`)) problem(`The Invite button didn't open the share sheet with the room's link: ${JSON.stringify(shared)}`);
    if (await host.evaluate<boolean>(`/Copied/.test(document.querySelector(".invite--top")?.textContent ?? "")`)) problem("The Invite button copied the link after the share sheet took it");
    // Closing the sheet is an answer: nothing is copied behind the player's back.
    await host.evaluate(`Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(Object.assign(new Error("closed"), { name: "AbortError" })) })`);
    await host.evaluate(`document.querySelector(".invite--top .invite__copy").click()`);
    await sleep(400);
    if (await host.evaluate<boolean>(`/Copied|Couldn/.test(document.querySelector(".invite--top")?.textContent ?? "")`)) problem("Closing the share sheet still copied the link, or said it couldn't");
    await host.evaluate(`delete navigator.share`);

    // ---- A friend opens the invite link on a small phone, with the keyboard coming up ----
    const guest = await openPhone("Phone guest", "small phone");
    await guest.send("Page.navigate", { url: `${site}/room/${code}` });
    await waitFor("the invite page", () => guest.evaluate<boolean>(`!!document.querySelector(".home__dialog--invite input")`));
    await sleep(500);
    await auditSizes(guest, "The invite page", "small phone");
    // The keyboard takes about 45% of the height (55% sideways); Chrome then makes the page that much shorter.
    for (const size of Object.keys(SIZES) as SizeName[]) {
      const { width, height } = SIZES[size];
      await resize(guest, { width, height: Math.round(height * (size === "phone sideways" ? 0.45 : 0.55)) });
      await guest.evaluate(`document.querySelector(".home__dialog--invite input").focus()`);
      await sleep(500);
      const field = await guest.evaluate<string>(`(() => { const r = document.querySelector(".home__dialog--invite input").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + innerHeight; })()`);
      const join = await guest.evaluate<string>(buttonOnScreen("Join the room"));
      if (field !== "yes") problem(`The invite page, ${size} with the keyboard up: the name box is not on the screen (${field})`);
      if (join !== "yes") problem(`The invite page, ${size} with the keyboard up: Join the room is not on the screen (${join})`);
    }
    await resize(guest, "small phone");
    await sleep(300);
    await guest.evaluate(typeInto(".home__dialog--invite input", "Gus"));
    await waitFor("Join the room", () => guest.evaluate<boolean>(pressButton("Join the room")));
    await waitFor("the guest's waiting room", () => guest.evaluate<boolean>(`!!document.querySelector(".room .room-code")`));
    await sleep(800);
    await auditSizes(guest, "The guest's waiting room", "small phone");
    log(`  online on phones: room ${code}, a guest joined by the invite link`);

    // ---- Watching, and a player's connection lost, as the phones show them (before the game starts) ----
    const watcher = await openPhone("Phone watcher", "phone");
    await watcher.send("Page.navigate", { url: `${site}/room/${code}` });
    await waitFor("the invite page for the watcher", () => watcher.evaluate<boolean>(`!!document.querySelector(".home__dialog--invite .front__note .text-button")`));
    await watcher.evaluate(`document.querySelector(".home__dialog--invite .front__note .text-button").click()`);
    await waitFor("the watcher in the room", () => watcher.evaluate<boolean>(`!!document.querySelector(".room__waiting, .room__watching")`));
    await sleep(600);
    await auditSizes(watcher, "Watching the waiting room", "phone");
    if (!(await watcher.evaluate<boolean>(`/watching/i.test(document.querySelector(".room__waiting, .room__watching")?.textContent ?? "")`))) problem("A watcher's waiting room doesn't say they are watching");
    // The guest's connection goes: the host's phone shows that seat as lost, wrapped inside its own seat.
    cutOff = true;
    await guest.send("Network.enable");
    await guest.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await guest.evaluate(`dispatchEvent(new Event("offline"))`);
    await waitFor("the guest's banner", () => guest.evaluate<boolean>(`!!document.querySelector(".room .banner")`), 15_000);
    for (const size of Object.keys(SIZES) as SizeName[]) {
      await resize(guest, size);
      await sleep(400);
      const fits = await guest.evaluate<boolean>(`(() => { const b = document.querySelector(".room .banner").getBoundingClientRect(); return b.right <= innerWidth + 0.5 && b.left >= -0.5; })()`);
      const covers = await guest.evaluate<boolean>(`(() => { const b = document.querySelector(".room .banner").getBoundingClientRect(); return [...document.querySelectorAll(".room__top button")].some((el) => { const r = el.getBoundingClientRect(); return b.top < r.bottom - 1 && b.bottom > r.top + 1 && b.left < r.right && b.right > r.left; }); })()`);
      if (covers) problem(`"Connection lost" covers a button of the top bar on the guest's phone (${size})`);
      if (!fits) problem(`"Connection lost" is wider than the screen on the guest's phone (${size})`);
    }
    await resize(guest, "small phone");
    await waitFor("the host to see the guest's seat as lost", () => host.evaluate<boolean>(`!!document.querySelector(".stage__seat--away")`), 40_000);
    await auditSizes(host, "The host's waiting room with a seat's connection lost", "phone");
    const overflowing = await host.evaluate<boolean>(`(() => { const seat = document.querySelector(".stage__seat--away"); const note = seat.querySelector(".stage__note").getBoundingClientRect(); const box = seat.getBoundingClientRect(); return note.left < box.left - 1 || note.right > box.right + 1; })()`);
    if (overflowing) problem("A seat's \"Connection lost\" runs outside its own seat on the host's phone");
    await guest.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await guest.evaluate(`dispatchEvent(new Event("online"))`);
    await waitFor("the guest back", () => host.evaluate<boolean>(`!document.querySelector(".stage__seat--away")`), 40_000);
    cutOff = false;
    for (const page of [host, guest]) await tapSomewhere(page);

    // ---- The host starts; both phones play ----
    await waitFor("the host's Start button", () => host.evaluate<boolean>(`!!document.querySelector(".room__start:not([disabled])")`));
    await host.evaluate(`document.querySelector(".room__start").click()`);
    await waitFor("the game on both phones", async () => (await host.evaluate<boolean>(`!!document.querySelector(".phone-player")`)) && (await guest.evaluate<boolean>(`!!document.querySelector(".phone-player")`)), 30_000);
    const moves = async (page: Devtools) => page.evaluate<number>(`JSON.parse(sessionStorage.getItem("boardgame.online") ?? "null")?.game?.moves.length ?? 0`);
    const end = Date.now() + ctx.playMs;
    let lastLook = 0;
    while (Date.now() < end) {
      for (const [name, page] of [["host", host], ["guest", guest]] as const) {
        await page.evaluate(PLAY_STEP);
        if (await page.evaluate<boolean>(SCROLLS)) problem(`The ${name}'s phone scrolls while playing online`);
      }
      if (Date.now() - lastLook > 4000) {
        lastLook = Date.now();
        const [a, b] = [await host.evaluate<{ quiet: boolean; cards: string[] }>(CARDS), await guest.evaluate<{ quiet: boolean; cards: string[] }>(CARDS)];
        await sleep(1200);
        const [c, d] = [await host.evaluate<{ quiet: boolean; cards: string[] }>(CARDS), await guest.evaluate<{ quiet: boolean; cards: string[] }>(CARDS)];
        if ([a, b, c, d].every((s) => s.quiet) && JSON.stringify(a) === JSON.stringify(c) && JSON.stringify(b) === JSON.stringify(d) && JSON.stringify(c.cards) !== JSON.stringify(d.cards)) {
          problem(`The two phones show different money: ${JSON.stringify(c.cards)} and ${JSON.stringify(d.cards)}`);
        }
      }
      await sleep(250);
    }
    const [hostMoves, guestMoves] = [await moves(host), await moves(guest)];
    if (hostMoves < 6) problem(`Playing online on phones, only ${hostMoves} moves in ${Math.round(ctx.playMs / 1000)} s: the game is too slow or stuck`);
    if (Math.abs(hostMoves - guestMoves) > 1) problem(`The phones have ${hostMoves} and ${guestMoves} moves`);
    log(`  online on phones: played ${hostMoves} moves; both screens agree`);
    await host.screenshot("online-phone-host");
    await guest.screenshot("online-phone-guest");
  } finally {
    for (const { id, page } of tabs) {
      page.close();
      await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${id}`).catch(() => undefined);
    }
  }
}
