/**
 * The gestures part of the phone browser check (13.5): what `npm run check:browser -- --phone` does after its game on one
 * phone. With real touch events (DevTools `Input.dispatchTouchEvent`) on a game made for it (phoneScenarios.ts) it
 * pinches the board in, drags it as far as a finger can, double-taps it out and in, rolls (the board goes back to
 * rest), long-presses a tile for its card, slides the row of six players, and checks the page itself can't be zoomed
 * or pulled. Through all of it the zoomed board must cover where it stood at rest: it never leaves the screen.
 */
import { Devtools, sleep, waitFor } from "./browserTools.js";
import { SAVED_GAME_KEY, SCENARIOS, type ScenarioName } from "./phoneScenarios.js";
import { resize } from "./phoneTools.js";

export interface PhoneGesturesContext {
  debugPort: number;
  site: string;
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
}

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export async function phoneGestures(ctx: PhoneGesturesContext): Promise<void> {
  const { problem, log } = ctx;
  const tabs: Array<{ id: string; page: Devtools }> = [];

  async function open(name: ScenarioName, settleMs = 900): Promise<Devtools> {
    const target = (await (await fetch(`http://127.0.0.1:${ctx.debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, ctx.scratch);
    tabs.push({ id: target.id, page });
    page.listeners.push((method, params) => {
      if (method === "Runtime.exceptionThrown") problem(`gestures: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`gestures: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await resize(page, "phone");
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.send("Page.bringToFront");
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (!sessionStorage.getItem("scenario")) { sessionStorage.setItem("scenario", "1"); localStorage.setItem(${JSON.stringify(SAVED_GAME_KEY)}, ${JSON.stringify(SCENARIOS[name]())}); localStorage.removeItem(${JSON.stringify(SAVED_GAME_KEY + ".log")}); }`,
    });
    await page.send("Page.navigate", { url: `${ctx.site}/local?seed=scenario` });
    await waitFor("the game", () => page.evaluate<boolean>(`!!document.querySelector(".phone-player")`), 30_000);
    await sleep(settleMs);
    return page;
  }

  const touch = (page: Devtools, type: "touchStart" | "touchMove" | "touchEnd", points: Array<{ x: number; y: number }>) =>
    page.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })) });
  const tap = async (page: Devtools, at: { x: number; y: number }) => {
    await touch(page, "touchStart", [at]);
    await touch(page, "touchEnd", []);
  };
  const look = (page: Devtools) =>
    page.evaluate<{ transform: string; board: Box; out: boolean }>(`(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      return { transform: document.querySelector(".phone-zoom").style.transform, board: box(document.querySelector(".board")), out: !!document.querySelector(".phone-zoom__out") };
    })()`);
  const scaleOf = (transform: string) => Number(/scale\(([\d.]+)\)/.exec(transform)?.[1] ?? 1);
  const covers = (now: Box, rest: Box) => now.l <= rest.l + 1 && now.t <= rest.t + 1 && now.r >= rest.r - 1 && now.b >= rest.b - 1;

  try {
    const page = await open("manage");
    const rest = (await look(page)).board;
    const cx = (rest.l + rest.r) / 2;
    const cy = (rest.t + rest.b) / 2;

    // Pinch in: two fingers spread.
    await touch(page, "touchStart", [{ x: cx - 30, y: cy }, { x: cx + 30, y: cy }]);
    for (let i = 1; i <= 6; i++) {
      await touch(page, "touchMove", [{ x: cx - 30 - i * 12, y: cy }, { x: cx + 30 + i * 12, y: cy }]);
      await sleep(30);
    }
    await touch(page, "touchEnd", []);
    await sleep(400);
    const pinched = await look(page);
    if (scaleOf(pinched.transform) < 1.5) problem(`Pinching the board in didn't zoom it: ${pinched.transform}`);
    if (!pinched.out) problem("A zoomed board has no Zoom out button");
    if (!covers(pinched.board, rest)) problem(`The pinched board no longer covers where it stood: ${JSON.stringify(pinched.board)}`);

    // Drag it far in one direction, then the other: it stops at its limits, never leaving the screen.
    for (const [dx, dy] of [[60, 30], [-60, -30]] as const) {
      await touch(page, "touchStart", [{ x: cx, y: cy }]);
      for (let i = 1; i <= 12; i++) {
        await touch(page, "touchMove", [{ x: cx + i * dx, y: cy + i * dy }]);
        await sleep(15);
      }
      await touch(page, "touchEnd", []);
      await sleep(350);
      const dragged = await look(page);
      if (!covers(dragged.board, rest)) problem(`A long drag took the board off its place: ${JSON.stringify(dragged.board)} (rest ${JSON.stringify(rest)})`);
    }

    // A tap straight after a drag is a tap: the drag had no click to take.
    const near = await page.evaluate<{ x: number; y: number; index: number } | null>(`(() => {
      const stage = document.querySelector(".phone-stage").getBoundingClientRect();
      for (const el of document.querySelectorAll(".tile")) { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x > stage.left + 40 && x < stage.right - 40 && y > stage.top + 40 && y < stage.bottom - 40) return { x, y, index: Number(el.dataset.tile) }; }
      return null;
    })()`);
    if (!near) problem("Dragged to its corner, the zoomed board shows no tile");
    else {
      await touch(page, "touchStart", [{ x: cx, y: cy }]);
      await touch(page, "touchMove", [{ x: cx - 20, y: cy - 20 }]);
      await touch(page, "touchEnd", []);
      await sleep(60);
      await tap(page, near);
      await sleep(400);
      if (!(await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop")`))) problem(`A tap on tile ${near.index} just after a drag was lost (at ${Math.round(near.x)}, ${Math.round(near.y)}: ${await page.evaluate<string>(`document.elementFromPoint(${near.x}, ${near.y})?.className ?? "nothing"`)}; ${(await look(page)).transform})`);
      if (scaleOf((await look(page)).transform) !== 1) problem("The board stayed zoomed under the card that opened");
      // A window is open: fingers on it zoom nothing.
      await touch(page, "touchStart", [{ x: cx - 30, y: cy }]);
      await touch(page, "touchStart", [{ x: cx - 30, y: cy }, { x: cx + 30, y: cy }]);
      await touch(page, "touchMove", [{ x: cx - 110, y: cy }, { x: cx + 110, y: cy }]);
      await touch(page, "touchEnd", []);
      await sleep(300);
      if (scaleOf((await look(page)).transform) !== 1) problem("A pinch over an open window zoomed it");
      await waitFor("the card to close", async () => {
        await page.evaluate(`document.querySelector(".dialog-backdrop .card-close, .dialog-backdrop [aria-label=Close]")?.click()`);
        return !(await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop")`));
      }, 8000);
      if (scaleOf((await look(page)).transform) !== 1) problem("The board went back to its zoom after the card closed");
    }

    // One finger planted, the other moving: still a pinch.
    await touch(page, "touchStart", [{ x: cx, y: cy }]);
    await touch(page, "touchStart", [{ x: cx, y: cy }, { x: cx + 40, y: cy }]);
    for (let i = 1; i <= 5; i++) await touch(page, "touchMove", [{ x: cx, y: cy }, { x: cx + 40 + i * 12, y: cy }]);
    await touch(page, "touchEnd", []);
    await sleep(400);
    if (scaleOf((await look(page)).transform) < 1.5) problem("A pinch with one finger planted didn't zoom");
    const stage = await page.evaluate<{ x: number; y: number }>(`(() => { document.querySelector('.tile[data-tile="0"]').focus({ focusVisible: true }); const s = document.querySelector(".phone-stage"); return { x: s.scrollLeft, y: s.scrollTop }; })()`);
    if (stage.x !== 0 || stage.y !== 0) problem(`Focusing a tile scrolled the board's stage (${stage.x}, ${stage.y})`);
    await sleep(300);
    if (scaleOf((await look(page)).transform) !== 1) problem("A tile reached with the keyboard stayed out of the zoomed view");
    await tap(page, { x: cx, y: cy - 80 });
    await sleep(120);
    await tap(page, { x: cx, y: cy - 80 });
    await sleep(500);

    // Double-tap: out, then in.
    const empty = { x: cx, y: cy - 80 };
    await tap(page, empty);
    await sleep(120);
    await tap(page, empty);
    await sleep(500);
    if (scaleOf((await look(page)).transform) !== 1) problem("A double-tap on a zoomed board didn't take it back to rest");
    // A long press on a tile shows its card.
    const tile = await page.evaluate<{ x: number; y: number }>(`(() => { const r = document.querySelector('.tile[data-tile="19"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await touch(page, "touchStart", [tile]);
    await sleep(750);
    const card = await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop .place-card")`);
    await touch(page, "touchEnd", []);
    await sleep(300);
    if (!card) problem("A long press on a tile didn't show its card");
    else if (!(await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop .place-card")`))) problem("Lifting the finger after a long press closed the card");
    // A short tap doesn't take the long press's place, and neither does a finger that wanders off.
    await waitFor("the card to close", async () => {
      await page.evaluate(`document.querySelector(".dialog-backdrop .card-close, .dialog-backdrop [aria-label=Close]")?.click()`);
      return !(await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop")`));
    }, 8000);
    await sleep(300);
    await touch(page, "touchStart", [tile]);
    await touch(page, "touchMove", [{ x: tile.x + 40, y: tile.y }]);
    await sleep(700);
    await touch(page, "touchEnd", []);
    await sleep(300);
    if (await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop .place-card")`)) problem("A finger that moved off a tile still counted as a long press");
    await tap(page, empty);
    await sleep(120);
    await tap(page, empty);
    await sleep(500);
    if (scaleOf((await look(page)).transform) < 1.9) problem("A double-tap on the board didn't zoom in");

    // The browser's own gestures are not the page's here.
    const css = await page.evaluate<{ game: string; stage: string; html: string }>(`({ game: getComputedStyle(document.querySelector(".game--phone")).touchAction, stage: getComputedStyle(document.querySelector(".phone-stage")).touchAction, html: getComputedStyle(document.documentElement).overscrollBehaviorY })`);
    if (css.game !== "pan-x pan-y") problem(`The game page lets the browser zoom it (touch-action ${css.game}, expected pan-x pan-y)`);
    if (css.stage !== "none") problem(`The board's stage lets the browser take its gestures (touch-action ${css.stage}, expected none)`);
    if (css.html !== "none") problem(`The page can be pulled to refresh (overscroll-behavior ${css.html})`);

    // Zoomed in again, something moves: the board goes back to rest by itself.
    await waitFor("no window open", async () => !(await page.evaluate<boolean>(`!!document.querySelector(".dialog-backdrop")`)), 8000);
    if (scaleOf((await look(page)).transform) < 1.9) problem("The board wasn't zoomed in before the roll");
    await page.evaluate(`document.querySelector(".dice--tap, .roll-button--tap")?.click()`);
    await sleep(1500);
    if (scaleOf((await look(page)).transform) !== 1) problem("The board stayed zoomed when a piece moved");
    // While it moves the board can't be zoomed.
    await tap(page, empty);
    await sleep(100);
    await tap(page, empty);
    await sleep(300);
    if (scaleOf((await look(page)).transform) !== 1) problem("The board could be zoomed while a piece moved");

    // A real tap is not perfectly still: 10 px of wander still rolls the dice and presses a window's button.
    const wobble = async (on: Devtools, selector: string) => {
      const at = await on.evaluate<{ x: number; y: number }>(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await touch(on, "touchStart", [at]);
      await touch(on, "touchMove", [{ x: at.x + 10, y: at.y }]);
      await touch(on, "touchEnd", []);
      await sleep(400);
    };
    const saved = (on: Devtools) => on.evaluate<string>(`localStorage.getItem(${JSON.stringify(SAVED_GAME_KEY)})`);
    const buying = await open("buy");
    const unsold = await saved(buying);
    await wobble(buying, ".dialog-backdrop .roll-button");
    if ((await saved(buying)) === unsold) problem("A tap on Buy that wandered 10 px was lost");
    const rolling = await open("crowd");
    const unrolled = await saved(rolling);
    await wobble(rolling, ".dice--tap");
    if ((await saved(rolling)) === unrolled) problem("A tap on the dice that wandered 10 px was lost");
    log("  phone gestures: pinch, drag to the limits, double-tap, back to rest on a move, long press, taps that wander");

    // Zoomed in and turned: the board keeps to its limits on the new screen, not those of the old one.
    {
      const turned = await open("manage");
      const { l, t, r } = (await look(turned)).board;
      const top = { x: (l + r) / 2, y: t + 100 };
      await tap(turned, top);
      await sleep(120);
      await tap(turned, top);
      await sleep(500);
      await touch(turned, "touchStart", [{ x: top.x, y: 300 }]);
      for (let i = 1; i <= 10; i++) await touch(turned, "touchMove", [{ x: top.x, y: 300 + i * 45 }]);
      await touch(turned, "touchEnd", []);
      await sleep(300);
      if (scaleOf((await look(turned)).transform) < 1.9) problem("The board to be turned was never zoomed in");
      await resize(turned, "phone sideways");
      await sleep(700);
      const gap = await turned.evaluate<string>(`(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(); const board = box(".board"), stage = box(".phone-stage"); const rest = { width: board.width / ${scaleOf((await look(turned)).transform)}, height: board.height / ${scaleOf((await look(turned)).transform)} }; const top = stage.top + (stage.height - rest.height) / 2; return board.top > top + 2 ? Math.round(board.top - top) + " px under its place" : board.bottom < top + rest.height - 2 ? "over its place" : ""; })()`);
      if (gap) problem(`Zoomed in and turned sideways, the board hangs ${gap}`);
    }

    // The turn is over but for passing it, and the player looks around: it doesn't pass, and there is a button that does it.
    for (const [what, begin] of [
      ["zoomed in", async (on: Devtools) => { await tap(on, empty); await sleep(120); await tap(on, empty); }],
      ["with a sheet open", async (on: Devtools) => void (await on.evaluate(`[...document.querySelectorAll(".phone-bar button")].find((b) => b.textContent.includes("Properties")).click()`))],
    ] as const) {
      const waiting = await open("over", 0);
      const turn = () => waiting.evaluate<number>(`JSON.parse(localStorage.getItem(${JSON.stringify(SAVED_GAME_KEY)})).state.turn.number`);
      const first = await turn();
      await begin(waiting);
      await sleep(3500);
      if ((await turn()) !== first) problem(`The turn passed by itself while its player looked around, ${what}`);
      const button = `[...document.querySelectorAll(".phone-tool")].find((b) => b.textContent === "End turn")`;
      if (!(await waiting.evaluate<boolean>(`!!${button} && ${button}.contains(document.elementFromPoint(${button}.getBoundingClientRect().left + 10, ${button}.getBoundingClientRect().top + 10))`))) problem(`The turn waits while its player looks around, ${what}, and there is no End turn to press`);
      else {
        await waiting.evaluate(`${button}.click()`);
        await waitFor("the next turn", async () => (await turn()) !== first, 3000).catch(() => problem(`End turn does nothing, ${what}`));
      }
    }
    log("  phone gestures: turned while zoomed the board keeps its limits, and a turn that waits for its player has an End turn");

    // Six players: the row slides.
    const crowd = await open("crowd");
    const row = await crowd.evaluate<{ wide: number; shown: number; players: number }>(`(() => { const r = document.querySelector(".phone-players"); return { wide: r.scrollWidth, shown: r.clientWidth, players: r.children.length }; })()`);
    if (row.players !== 6 || row.wide <= row.shown) problem(`Six players are all squeezed into the row (${row.wide} px of players in ${row.shown} px)`);
    // The player whose turn it is is in sight when the game opens, and when the turn is theirs again it slides to them.
    const inSight = await crowd.evaluate<boolean>(`(() => { const row = document.querySelector(".phone-players").getBoundingClientRect(); const card = document.querySelector(".phone-player--current").getBoundingClientRect(); return card.left >= row.left - 1 && card.right <= row.right + 1; })()`);
    if (!inSight) problem("With six players the one whose turn it is isn't in sight in the row");
    const sliding = await crowd.evaluate<{ x0: number; x1: number }>(`document.querySelector(".phone-players").scrollLeft = 0, ({ x0: document.querySelector(".phone-players").scrollLeft, x1: 0 })`);
    const bar = await crowd.evaluate<{ x: number; y: number }>(`(() => { const r = document.querySelector(".phone-players").getBoundingClientRect(); return { x: r.right - 20, y: r.top + r.height / 2 }; })()`);
    await touch(crowd, "touchStart", [bar]);
    for (let i = 1; i <= 8; i++) {
      await touch(crowd, "touchMove", [{ x: bar.x - i * 30, y: bar.y }]);
      await sleep(15);
    }
    await touch(crowd, "touchEnd", []);
    await sleep(500);
    const slid = await crowd.evaluate<number>(`document.querySelector(".phone-players").scrollLeft`);
    if (!(slid > sliding.x0 + 40)) problem(`A swipe along the row of players didn't slide it (${sliding.x0} to ${slid})`);
    log("  phone gestures: six players, the row slides");
  } finally {
    for (const { id, page } of tabs) {
      page.close();
      await fetch(`http://127.0.0.1:${ctx.debugPort}/json/close/${id}`).catch(() => undefined);
    }
  }
}
