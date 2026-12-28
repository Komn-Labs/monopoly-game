/**
 * The online part of the phone browser check (13.1): what `npm run check:browser -- --phone` does
 * after its game on one phone. One phone page makes a room, a second phone page joins it by the
 * invite link, they start and play. On the way it checks what a phone needs of these pages:
 *   - nothing to tap is smaller than 44 × 44 px, at a small phone, a phone and a phone sideways;
 *   - no page scrolls sideways, and the waiting room's Start (or its wait) stays on the screen;
 *   - with the keyboard up (the page is made shorter, as Chrome does) the name box and Join the
 *     room are both still on the screen;
 *   - the invite button opens the phone's share sheet, with the room's link;
 *   - once playing, both screens fit without scrolling and show the same money, upright and turned sideways.
 */
import { agree, createRoom, HOME_NAME, PLAY_STEP, sleep, waitFor, Devtools } from "./browserTools.js";
import { SIZES, SIZE_NAMES, auditSizes as auditPhone, resize, type SizeName } from "./phoneTools.js";

export interface PhoneOnlineContext {
  /** Chrome's DevTools port and the game's address. */
  debugPort: number;
  site: string;
  /** Where screenshots go. */
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
  /** How long both phones play (ms), at least. */
  playMs: number;
}

/** The page's own scrolling: a game on a phone is one screen that never scrolls. */
const SCROLLS = `document.documentElement.scrollHeight > document.documentElement.clientHeight + 1 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`;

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
  return r.top >= 0 && r.left >= 0 && r.bottom <= document.documentElement.clientHeight + 0.5 && r.right <= document.documentElement.clientWidth + 0.5 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + document.documentElement.clientHeight;
})()`;

/** Makes sockets that can be told to hear nothing: `__killSockets()` does it to the ones open now, not to later ones. */
const QUIET_SOCKETS = `(() => {
  const Original = window.WebSocket;
  const open = [];
  window.WebSocket = function (...args) { const socket = new Original(...args); open.push(socket); return socket; };
  window.WebSocket.prototype = Original.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  const add = Original.prototype.addEventListener;
  Original.prototype.addEventListener = function (type, listener, ...rest) {
    if (type !== "message" && type !== "close") return add.call(this, type, listener, ...rest);
    return add.call(this, type, (event) => { if (!this.__silent) listener(event); }, ...rest);
  };
  window.__killSockets = () => open.forEach((socket) => { socket.__silent = true; });
})();`;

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
      // Chrome closes a frozen page's connection (it keeps the page in its back-forward cache) and says so.
      if (method === "Log.entryAdded" && String(params.entry.text).includes("Back-Forward Cache")) return;
      if (method === "Log.entryAdded" && params.entry.level === "error") problem(`${name}: browser error: ${params.entry.text} ${params.entry.url ?? ""}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    // Every socket the page opens can be made silent without closing it, as a phone that slept leaves it: what comes from
    // the server is then dropped (the way back to life is the page's, not the browser's).
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: QUIET_SOCKETS });
    await resize(page, size);
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    return page;
  }

  /** A real tap on a part of the page that does nothing: the browser then lets the page buzz, as it does for a player who has tapped. */
  const tapSomewhere = async (page: Devtools): Promise<void> => {
    await page.send("Page.bringToFront");
    for (const type of ["touchStart", "touchEnd"]) await page.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchStart" ? [{ x: 8, y: 8 }] : [] });
  };

  const auditSizes = (page: Devtools, what: string, back: SizeName) => auditPhone(page, what, back, problem);

  try {
    // ---- The host makes a room ----
    const host = await openPhone("Phone host", "phone");
    // A new player, whatever another part of the check did in this browser before: the terms are asked. (Read as the page loads.)
    await host.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.protocol.startsWith("http") && !sessionStorage.getItem("new")) { sessionStorage.setItem("new", "1"); localStorage.removeItem("boardgame.terms"); localStorage.removeItem("boardgame.counted"); }`,
    });
    await host.send("Page.navigate", { url: `${site}/` });
    await waitFor("the home page on the host's phone", () => host.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`));
    await host.evaluate(typeInto(HOME_NAME, "Pia"));
    await createRoom(host);
    await waitFor("the terms", () => host.evaluate<boolean>(`!!document.querySelector(".terms")`));
    await auditSizes(host, "The terms", "phone");
    // The phone's Back closes them and nothing else: the new room behind them stays as it was chosen (13.2).
    await host.evaluate(`history.back()`);
    await waitFor("Back to close the terms", async () => !(await host.evaluate<boolean>(`!!document.querySelector(".terms")`)), 5000);
    if (!(await host.evaluate<boolean>(`!!document.querySelector(".home__create")`))) problem("Back with the terms open closed the new room too, or left the home page");
    await waitFor("Create Room again", () => host.evaluate<boolean>(pressButton("Create Room")));
    await waitFor("the terms again", () => host.evaluate<boolean>(`!!document.querySelector(".terms")`));
    // Its button and what it agrees to are in sight without scrolling, at every size.
    for (const size of SIZE_NAMES) {
      await resize(host, size);
      await sleep(200);
      const fit = await host.evaluate<string | null>(`(() => {
        const [words, button] = [".terms__agree", ".terms .big-button"].map((part) => document.querySelector(part).getBoundingClientRect());
        return words.top >= 0 && words.bottom <= button.top + 0.5 && button.bottom <= document.documentElement.clientHeight + 0.5 ? null : JSON.stringify({ words, button, high: document.documentElement.clientHeight });
      })()`);
      if (fit) problem(`The terms, ${size}: what the button agrees to isn't in sight beside it: ${fit}`);
    }
    await resize(host, "phone");
    await agree(host);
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
    for (const size of SIZE_NAMES) {
      await resize(host, size);
      await sleep(400);
      // Start (or the wait for players) is the way on: it must be on the screen, not below it.
      const way = await host.evaluate<string>(`(() => { const el = document.querySelector(".room__start"); if (!el) return "missing"; const r = el.getBoundingClientRect(); return r.bottom <= document.documentElement.clientHeight + 0.5 && r.top >= 0 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + document.documentElement.clientHeight; })()`);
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
    for (const size of SIZE_NAMES) {
      const { width, height } = SIZES[size];
      await resize(guest, { width, height: Math.round(height * (size === "phone sideways" ? 0.45 : 0.55)) });
      await guest.evaluate(`document.querySelector(".home__dialog--invite input").focus()`);
      await sleep(500);
      const field = await guest.evaluate<string>(`(() => { const r = document.querySelector(".home__dialog--invite input").getBoundingClientRect(); return r.top >= 0 && r.bottom <= document.documentElement.clientHeight + 0.5 ? "yes" : "no: " + Math.round(r.top) + " to " + Math.round(r.bottom) + " of " + document.documentElement.clientHeight; })()`);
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
    // The button can be pressed once the page has connected.
    await waitFor("the invite page for the watcher", () => watcher.evaluate<boolean>(`!!document.querySelector(".home__dialog--invite .front__note .text-button:not(:disabled)")`));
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
    for (const size of SIZE_NAMES) {
      await resize(guest, size);
      await sleep(400);
      const fits = await guest.evaluate<boolean>(`(() => { const b = document.querySelector(".room .banner").getBoundingClientRect(); return b.right <= document.documentElement.clientWidth + 0.5 && b.left >= -0.5; })()`);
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
    let turned = 0;
    // A slow computer gets longer, up to a minute, until there is enough to look at: six moves, one of them after the turn.
    const enough = async () => turned > 0 && (await moves(host)) >= Math.max(6, turned + 1);
    while (Date.now() < end || (Date.now() < end - ctx.playMs + 60_000 && !(await enough()))) {
      // Halfway both turn their phones: the game goes on sideways (13.10).
      if (!turned && Date.now() > end - ctx.playMs / 2) {
        turned = await moves(host);
        for (const page of [host, guest]) await resize(page, "phone sideways");
        await sleep(500);
      }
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
    if (hostMoves <= turned) problem("Playing online, nothing more happened once the phones were turned sideways");
    await resize(host, "phone");
    await resize(guest, "small phone");
    if (hostMoves < 6) problem(`Playing online on phones, only ${hostMoves} moves in a minute: the game is too slow or stuck`);
    if (Math.abs(hostMoves - guestMoves) > 1) problem(`The phones have ${hostMoves} and ${guestMoves} moves`);
    log(`  online on phones: played ${hostMoves} moves; both screens agree`);

    const turnOf = (page: Devtools) => page.evaluate<string>(`document.querySelector(".phone-player--current .phone-player__text")?.textContent ?? ""`);
    // Nothing is playing and no window is open (a phone waiting for another's turn has a disabled roll button, which CARDS counts as busy).
    const quiet = (page: Devtools) => page.evaluate<boolean>(`!document.querySelector(".action-bar[data-busy], .dialog-backdrop")`);
    const cards = async (page: Devtools) => (await page.evaluate<{ cards: string[] }>(CARDS)).cards.join(" ");
    /** Plays both phones on until the host is about to roll (so the guest can write, or be away, during the turn). */
    const untilHostsTurn = async () => {
      const end = Date.now() + 90_000;
      while (Date.now() < end) {
        // The host is about to roll (the dice wait for a tap): the guest is not the one to play, and no window of its own opens.
        const mine = await turnOf(guest);
        if (mine !== "You" && mine !== "" && (await host.evaluate<boolean>(`!!document.querySelector(".dice--tap")`)) && (await quiet(host))) return true;
        for (const page of [host, guest]) await page.evaluate(PLAY_STEP);
        await sleep(250);
      }
      return false;
    };

    // ---- Writing in the chat while the other phone writes and plays: the keyboard stays, and so do the words ----
    const HALF = "Half a mess";
    const words = () => guest.evaluate<{ on: boolean; value: string | undefined }>(`({ on: document.activeElement?.matches(".chat__input") ?? false, value: document.querySelector(".chat__input")?.value })`);
    const openChat = async (page: Devtools) => {
      await waitFor("the chat", async () => {
        if (await page.evaluate<boolean>(`!!document.querySelector(".chat__input")`)) return true;
        await page.evaluate(`document.querySelector("button[aria-label^=Chat]")?.click()`);
        return false;
      }, 20_000);
    };
    // On the guest's own turn a window for them (Buy, a tax) would open and close the chat, as it should.
    if (!(await untilHostsTurn())) problem("Before the chat: the game never came to the host's turn");
    await waitFor("the guest's phone to finish the last move", () => quiet(guest), 15_000);
    await openChat(guest);
    await guest.evaluate(typeInto(".chat__input", HALF));
    await openChat(host);
    await host.evaluate(typeInto(".chat__input", "Hello from Pia"));
    await host.evaluate(`document.querySelector(".chat__input").form.requestSubmit()`);
    await waitFor("the host's message on the guest's phone", () => guest.evaluate<boolean>(`document.querySelector(".chat").textContent.includes("Hello from Pia")`));
    await host.evaluate(`document.querySelector(".sheet__close")?.click()`);
    const before = await moves(guest);
    for (const stop = Date.now() + 15_000; Date.now() < stop && (await moves(guest)) === before; await sleep(250)) await host.evaluate(PLAY_STEP);
    const writing = await words();
    if (!writing.on) problem("Writing in the chat on a phone, the keyboard closes when another player writes or plays");
    if (writing.value !== HALF) problem(`Writing in the chat on a phone, the words are lost when another player writes or plays: "${writing.value}"`);
    if (await guest.evaluate<boolean>(`!!document.querySelector(".sheet")`)) await guest.evaluate(`document.querySelector(".sheet__close").click()`);
    await sleep(400);
    await openChat(guest);
    if ((await words()).value !== HALF) problem("Words not sent yet are gone when the chat is opened again");
    await guest.evaluate(typeInto(".chat__input", ""));
    await guest.evaluate(`document.querySelector(".sheet__close")?.click()`);
    log("  online on phones: the chat keeps the keyboard and the words while the other phone writes and plays");

    // ---- A phone that goes to another app and comes back (13.4) ----
    const rounds: Array<{ kind: "hidden" | "silent" | "frozen"; what: string }> = [
      { kind: "hidden", what: "another app for 20 s, the connection kept" },
      { kind: "silent", what: "another app for 20 s, the connection dead after the host's first move (a phone that fell asleep)" },
      { kind: "frozen", what: "frozen for 20 s (the phone's memory taken back)" },
    ];
    for (const { kind, what } of rounds) {
      let said = false;
      for (let attempt = 0; attempt < 3 && !said; attempt++) {
        if (!(await untilHostsTurn())) {
          problem(`Away (${what}): the game never came to the host's turn`);
          break;
        }
        await host.send("Page.bringToFront"); // the guest's page is now hidden
        if (kind === "frozen") await guest.send("Page.setWebLifecycleState", { state: "frozen" });
        const away = Date.now() + 20_000;
        const before = await moves(guest);
        let dead = false;
        while (Date.now() < away) {
          // It has the first of the moves and misses the rest: what it is told must be about all of them.
          if (kind === "silent" && !dead && ((await moves(guest)) > before || Date.now() > away - 10_000)) {
            await guest.evaluate(`window.__killSockets()`);
            dead = true;
          }
          await host.evaluate(PLAY_STEP);
          await sleep(400);
        }
        // The host's own last move is over before the guest looks: what the guest is asked to have jumped over is what it missed.
        await waitFor("the host to finish its move", () => quiet(host), 8000).catch(() => undefined);
        if (kind === "frozen") await guest.send("Page.setWebLifecycleState", { state: "active" });
        const back = Date.now();
        await guest.send("Page.bringToFront");
        // Caught up: the same moves as the host, and the connection back, in a few seconds (the page asks at once;
        // left to itself it would notice only after most of a minute).
        const caught = () => guest.evaluate<boolean>(`(() => { const s = JSON.parse(sessionStorage.getItem("boardgame.online") ?? "null"); return !!s?.game && !document.querySelector(".room .banner, .banner") && document.querySelectorAll(".phone-player").length > 0; })()`);
        await waitFor(`the guest to be back and caught up (${kind})`, async () => (await caught()) && (await moves(guest)) === (await moves(host)), 12_000).catch(async () => problem(`Away (${what}): the guest was not back and caught up ${Math.round((Date.now() - back) / 1000)} s after returning (${await moves(guest)} moves, the host ${await moves(host)})`));
        const took = Date.now() - back;
        if (took > 8000) problem(`Away (${what}): it took ${Math.round(took / 1000)} s to come back, expected a few`);
        // The moves it missed were not played one by one: nothing is busy a moment later.
        // (Played one by one, the moves of a turn take more than a few seconds; jumped over, nothing is playing.)
        if (kind !== "frozen") await waitFor("the missed moves not to be playing", () => quiet(guest), 2500).catch(() => problem(`Away (${what}): the missed moves are still playing on the guest's screen`));
        // What was missed is said, once; the buttons are ours.
        const sheet = await waitFor("the away sheet", () => guest.evaluate<boolean>(`!!document.querySelector(".sheet .away")`), 3500).then(() => true, () => false);
        if (sheet) {
          const text = await guest.evaluate<string>(`document.querySelector(".sheet")?.textContent ?? ""`);
          if (!/While you were away/.test(text)) problem(`Away (${what}): the sheet doesn't say what it is: "${text.slice(0, 80)}"`);
          // Whose turn it says it is, is whose turn it is.
          const [says, turn] = await guest.evaluate<[string, string]>(`[document.querySelector(".away__turn")?.textContent ?? "", document.querySelector(".phone-player--current .phone-player__text")?.textContent ?? ""]`);
          if (!(turn === "You" ? says.includes("It is your turn") : says.includes(`It is ${turn}’s turn`))) problem(`Away (${what}): the sheet says "${says}", and it is the turn of ${turn}`);
          if (!(await guest.evaluate<boolean>(pressButton("Back to the game", ".sheet")))) problem(`Away (${what}): the sheet has no "Back to the game" button`);
          await sleep(400);
          if (await guest.evaluate<boolean>(`!!document.querySelector(".sheet .away")`)) problem(`Away (${what}): the sheet stays after "Back to the game"`);
          said = true;
        }
        await waitFor("both screens quiet", async () => (await quiet(host)) && (await quiet(guest)), 15_000).catch(() => undefined);
        if ((await cards(host)) !== (await cards(guest))) problem(`Away (${what}): after coming back the phones show different money: ${await cards(host)} and ${await cards(guest)}`);
      }
      if (!said) problem(`Away (${what}): in three tries the guest was never told what happened while away`);
    }
    log("  online on phones: away for 20 s three ways, each came back caught up with the same money and was told what it missed");
    await host.screenshot("online-phone-host");
    await guest.screenshot("online-phone-guest");
  } finally {
    for (const { id, page } of tabs) {
      page.close();
      await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${id}`).catch(() => undefined);
    }
  }
}
