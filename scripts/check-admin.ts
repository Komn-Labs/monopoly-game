/**
 * The admin page beside a real game (14.8): `npm run check:browser -- --admin`. One tab plays an online
 * game with two bots, a second opens `/admin` with its key (docs/ADMIN.md). It checks that:
 *   - Live lists that game, with the same players and the same money as the game's own screen;
 *   - Open shows that game's board with the same owners, and the same money;
 *   - every page of the menu opens, and that game, on a computer, a tablet and two phones: nothing
 *     wider than the screen, nothing too small to tap, no number that isn't one, and no error in the console;
 *   - the Server page's limits are the server's own (rooms.ts, saving.ts, stats/stats.ts);
 *   - a link for a post is made on the Links page, and a visit through it is counted there;
 *   - the player, who said that we may count her, is on Coming back;
 *   - a page that crashes in the middle of its game says so, and the Server page counts it.
 */
import { Devtools, PLAY_STEP, answerCounted, sleep, waitFor } from "./browserTools.js";
import { AUDIT, resize, settle, type Audit, type SizeName } from "./phoneTools.js";
import { MAX_ROOMS } from "../server/src/rooms.js";
import { MAX_ROWS_A_DAY } from "../server/src/saving.js";
import { MAX_STATS_ROWS_A_DAY } from "../server/src/stats/stats.js";

export const ADMIN_KEY = "only-for-the-checks-on-this-computer-admin";

export interface AdminContext {
  debugPort: number;
  site: string;
  scratch: string;
  problem: (message: string) => void;
  log: (message: string) => void;
  /** How long the game is played before the pages are looked at (ms). */
  playMs: number;
}

const BOTS = 2;
/** The game waits this long for a player who does nothing (`CLOCK_TIMES.idleMs`): the pages are looked at after the money. */
const SIZES_LOOKED_AT: readonly SizeName[] = ["small phone", "phone", "tablet upright"];

const typeInto = (selector: string, text: string) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

const press = (text: string, within = "body") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}) && !b.disabled && b.offsetParent !== null);
  found?.click();
  return !!found;
})()`;

/** The players on the game's own screen: quiet when no money is moving. */
const CARDS = `(() => ({
  quiet: !document.querySelector(".action-bar[data-busy], .action-bar .roll-button[disabled]") && !document.querySelector(".dialog-backdrop"),
  cards: [...document.querySelectorAll(".players .player")].map((el) => ({
    name: el.querySelector(".player__name").textContent.trim(),
    money: [...el.querySelector(".player__cash").childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim(),
  })),
}))()`;
interface Cards {
  quiet: boolean;
  cards: Array<{ name: string; money: string }>;
}

export async function adminPages({ debugPort, site, scratch, problem, log, playMs }: AdminContext): Promise<void> {
  /** A tab whose errors are problems, until it is crashed on purpose. */
  const openTab = async (name: string, expected: { errors: boolean }) => {
    const target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
    const page = await Devtools.connect(target.webSocketDebuggerUrl, scratch);
    page.listeners.push((method, params) => {
      if (expected.errors) return;
      if (method === "Runtime.exceptionThrown") problem(`${name}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") problem(`${name}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
      if (method === "Log.entryAdded" && params.entry.level === "error") problem(`${name}: browser error: ${params.entry.text} ${params.entry.url ?? ""}`);
    });
    await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const close = async () => {
      page.close();
      await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
    };
    return { page, close };
  };
  const there = (page: Devtools, selector: string) => page.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);

  // ---- Ann opens a room with two bots, and plays ----
  const annsErrors = { errors: false };
  const { page: ann, close: closeAnn } = await openTab("The game", annsErrors);
  await ann.send("Page.navigate", { url: `${site}/` });
  await waitFor("the home page", () => ann.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`));
  await ann.evaluate(typeInto(".home__start input", "Ann"));
  await ann.evaluate(press("Create a room"));
  await waitFor("the terms", () => there(ann, ".terms"));
  await ann.evaluate(`document.querySelector(".terms__agree input").click()`);
  await waitFor("Accept and play", () => ann.evaluate<boolean>(press("Accept and play", ".terms")));
  if (!(await answerCounted(ann, true))) problem("Ann wasn't asked whether we may count her when she comes back");
  await waitFor("the waiting room", () => there(ann, ".room .room-code"));
  const code = (await ann.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
  for (let i = 1; i <= BOTS; i++) {
    await ann.evaluate(`document.querySelector(".stage__add-bot")?.click()`);
    await waitFor(`bot ${i}`, () => ann.evaluate<boolean>(`document.querySelectorAll(".stage__seat:not(.stage__seat--open) .bot-mark").length === ${i}`));
  }
  await waitFor("the Start button", () => there(ann, ".room__start:not([disabled])"));
  await ann.evaluate(`document.querySelector(".room__start").click()`);
  await waitFor("the game", () => there(ann, ".players .player"));
  log(`  room ${code}: playing for ${playMs / 1000} s…`);
  const end = Date.now() + playMs;
  while (Date.now() < end) {
    await ann.evaluate(PLAY_STEP);
    await sleep(250);
  }

  // ---- The admin page, in a tab beside it ----
  const { page: admin, close: closeAdmin } = await openTab("The admin page", { errors: false });
  await admin.send("Page.navigate", { url: `${site}/admin/live` });
  await waitFor("the admin page to ask for its key", () => there(admin, ".admin__login input"));
  await admin.evaluate(typeInto(".admin__login input", ADMIN_KEY));
  await waitFor("the button", () => admin.evaluate<boolean>(press("Open the dashboard")));
  const shown = () =>
    admin.evaluate<Array<{ name: string; money: string }>>(
      `[...document.querySelectorAll(${JSON.stringify(`.admin__room[aria-label="Room ${code}"] tbody tr`)})].map((row) => ({ name: row.querySelector("strong").textContent.trim(), money: row.cells[1]?.textContent.trim() ?? "" }))`,
    );
  await waitFor("Live to list the game", async () => (await shown()).length === 1 + BOTS);
  // Nobody presses anything any more: on Ann's turn the money stands still. An answer is up to 5 s old, and the bots play on until her turn.
  let seen: unknown;
  const same = async () => {
    const [rows, { quiet, cards }] = [await shown(), await ann.evaluate<Cards>(CARDS)];
    seen = { "the admin page": rows, "the game": cards };
    // A player who is out has no money there.
    return quiet && rows.length === cards.length && rows.every(({ name, money }, i) => cards[i]!.name.startsWith(name) && (money === "" || money === cards[i]!.money));
  };
  if (await waitFor("the same money", same, 60_000).then(() => true, () => false)) log("  Live lists the game with its players and their money");
  else problem(`Live doesn't show the players and the money of the game: ${JSON.stringify(seen)}`);

  // ---- Opened from there: the same owners on its board as on the game's own, and still the same money ----
  await admin.evaluate(`document.querySelector(${JSON.stringify(`a[href="/admin/live/${code}"]`)}).click()`);
  await waitFor("the game's board on the admin page", () => there(admin, ".admin__board"));
  const sameBoard = async () => {
    const [board, owners, money, { quiet, cards }] = [
      await admin.evaluate<string[]>(`[...document.querySelectorAll(".admin__tile")].flatMap((tile) => { const [name, says = ""] = tile.dataset.tip.split("\\n"); const owner = / owns it/.exec(says); return owner && !says.startsWith("Nobody ") ? [name + ": " + says.slice(0, owner.index)] : []; })`),
      await ann.evaluate<string[]>(`[...document.querySelectorAll(".tile[data-tile]")].flatMap((tile) => { const owned = /^(.*), owned by ([^,]*)/.exec(tile.title); return owned ? [owned[1] + ": " + owned[2]] : []; })`),
      await admin.evaluate<string[]>(`[...document.querySelectorAll(".admin__room tbody tr")].map((row) => row.cells[1]?.textContent.trim() ?? "")`),
      await ann.evaluate<Cards>(CARDS),
    ];
    seen = { "the admin page": { board, money }, "the game": { owners, cards } };
    return quiet && owners.length > 0 && board.slice().sort().join() === owners.slice().sort().join() && money.length === cards.length && money.every((one, i) => one === "" || one === cards[i]!.money);
  };
  if (await waitFor("the same board", sameBoard, 30_000).then(() => true, () => false)) log(`  opened, its board shows the same ${(seen as any)["the game"].owners.length} tiles with their owners`);
  else problem(`The opened game isn't the one on its own screen: ${JSON.stringify(seen)}`);

  // ---- Every page of the menu, and that game, at each size ----
  const goTo = (path: string) => admin.evaluate(`(() => { history.pushState(null, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate")); })()`);
  const pages = await admin.evaluate<Array<{ name: string; path: string }>>(`[...document.querySelectorAll(".admin__menu a")].map((a) => ({ name: a.querySelector("span").textContent, path: new URL(a.href).pathname }))`);
  if (pages.length < 10) problem(`The admin page's menu has only ${pages.map(({ name }) => name).join(", ")}`);
  for (const { name, path } of [...pages, { name: `Room ${code}`, path: `/admin/live/${code}` }]) {
    const wrong = (what: string) => problem(`The admin page's ${name} ${what}`);
    await admin.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await goTo(path);
    const ready = await waitFor(name, () => admin.evaluate<boolean>(`document.querySelector("main h1")?.textContent === ${JSON.stringify(name)} && !document.body.innerText.includes("Adding up the numbers")`), 15_000).then(() => true, () => false);
    if (!ready) {
      wrong("never showed its numbers");
      continue;
    }
    await settle(admin);
    const said = await admin.evaluate<string>(`document.querySelector("main").innerText`);
    const odd = said.match(/.{0,30}(\b(NaN|undefined|null|Infinity)\b|\[object ).{0,30}/);
    if (odd) wrong(`says "${odd[0]}"`);
    if (/doesn’t answer|can’t be reached/.test(said)) wrong(`has no numbers: "${said.slice(0, 200)}"`);
    const wide = await admin.evaluate<number>("document.documentElement.scrollWidth");
    if (wide > 1280) wrong(`is ${wide} px wide on a screen of 1280`);
    await admin.screenshot(`admin-${name}-computer`);
    for (const size of SIZES_LOOKED_AT) {
      await resize(admin, size);
      await settle(admin);
      const looked = await admin.evaluate<Audit>(AUDIT);
      if (looked.sideways) wrong(`is ${looked.width} px wide on a ${size} of ${looked.screen}`);
      if (looked.small.length > 0) wrong(`has parts too small to tap (under 44 × 44) on a ${size}: ${looked.small.join("; ")}`);
      await admin.screenshot(`admin-${name}-${size.replace(" ", "-")}`);
    }
  }
  log(`  ${pages.length} pages and the game, each at ${1 + SIZES_LOOKED_AT.length} sizes`);

  // ---- A link for a post, made as the owner does, and a visit through it: with this browser and address that is Ann again, who has played ----
  await admin.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goTo("/admin/links");
  await waitFor("the form for a link", () => there(admin, ".admin__form input"));
  await admin.evaluate(typeInto(".admin__form input", "Group A"));
  await waitFor("Make the link", () => admin.evaluate<boolean>(press("Make the link")));
  await waitFor("the link", () => there(admin, ".admin__made code"));
  const link = await admin.evaluate<string>(`document.querySelector(".admin__made code").textContent`);
  if (link !== `${site}/?ref=fb-a-01`) problem(`The link that was made is ${link}`);
  await waitFor("the link in the list", () => admin.evaluate<boolean>(`document.querySelector(".admin__scroll tbody")?.innerText.includes("Group A") ?? false`)).catch(() => problem("The list doesn't show the link that was made"));
  const { page: reader, close: closeReader } = await openTab("The post's reader", { errors: false });
  await reader.send("Page.navigate", { url: link });
  await waitFor("the home page by the link", () => reader.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`));
  await closeReader();

  // ---- The game's page crashes: the next time it draws a list, that fails ----
  annsErrors.errors = true;
  await ann.evaluate(`void (Array.prototype.map = () => { throw new Error("broken on purpose by the check"); })`);
  await waitFor("the crash page", async () => (await ann.evaluate(PLAY_STEP).catch(() => null), ann.evaluate<boolean>(`document.body.innerText.includes("Something went wrong")`)), 30_000);
  await sleep(1000);
  await closeAnn();

  // ---- The Server page: the server's own limits, and the crash, once the server has written it ----
  await admin.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  let said = "";
  const says = (what: RegExp, page = "server") => async () => {
    await admin.send("Page.navigate", { url: `${site}/admin/${page}` });
    await sleep(1500);
    said = await admin.evaluate<string>(`(document.querySelector("main")?.innerText ?? "").replace(/\\s+/g, " ")`);
    return what.test(said);
  };
  const expected: Array<[what: string, words: RegExp]> = [
    ["the crash", /Page crashed Someone online saw “Something went wrong” 1 /],
    ["the server's own limit of rooms", new RegExp(`Rooms open now \\d+ of ${MAX_ROOMS} \\(`)],
    ["the server's own limit of saved changes", new RegExp(`Saved changes today [\\d,]+ of ${MAX_ROWS_A_DAY.toLocaleString("en-US")} \\(`)],
    ["the server's own limit of stats rows", new RegExp(`statistics today [\\d,]+ of ${MAX_STATS_ROWS_A_DAY.toLocaleString("en-US")} \\(`)],
    ["the most people at once", /Most people at once 1 /],
    ["the game of this version", /now From \d+ \w+ 1 – – 1/],
  ];
  // Written soon after the last player has gone.
  await waitFor("the crash", says(expected[0]![1]), 40_000).catch(() => undefined);
  for (const [what, words] of expected) if (!words.test(said)) problem(`The Server page doesn't show ${what}. It says: "${said}"`);
  await admin.screenshot("admin-server-after");
  await waitFor("the visit by the link", says(/Group A Facebook, \d+ \w+ 1 1 100% 1 0 1 1 /, "links"), 20_000).catch(() => problem(`The Links page doesn't show the visit through the link. It says: "${said}"`));
  await admin.screenshot("admin-links-after");
  if (!(await says(/Different players 1 .* 1 new, and 0 who had played/, "returning")())) problem(`The Coming back page doesn't show Ann, who said yes. It says: "${said}"`);
  await closeAdmin();
  log("  the Server page shows the server's own limits, and the page that crashed; the Links page a player who came by a link; Coming back one who agreed to it");
}
