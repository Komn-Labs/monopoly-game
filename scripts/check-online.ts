/**
 * The online check: `npm run check:online`.
 *
 * Plays a real online game in several browser tabs against the real server:
 * two people and three bots in a room (docs/BOTS.md, section 8). It builds the
 * page, starts the server, and opens three tabs in headless Chrome:
 *   - Ann creates a room and adds three bots; Ben joins it by its link; Ann
 *     starts the game. Ann must accept the terms first; Ben, in the same browser,
 *     isn't asked again. Ann runs the bots (she is the host).
 *   - Ann picks the board: Ben sees her choice in the waiting room, and both play on it,
 *     also after a reload.
 *   - Ben closes his tab and opens the site again: the home page offers his seat
 *     (and not Ann's open tab), he takes it back, and it is the same seat.
 *   - Both join the live chat before the start (Chrome's pretend microphone
 *     plays `pretendVoice.ts`), and each must hear the other, straight from browser to browser.
 *     Ben must be alone in it once Ann's tab closes, and still be in it after
 *     his network was away and after the server restarted.
 *   - Both press the buttons a player would, on their own turns. While they
 *     play, the check requires that both screens show the same money for each
 *     player whenever the page is quiet, and that nobody sees a console error.
 *   - Halfway, Ann's tab is closed. The check requires that Ben becomes the
 *     bot runner, that the bots go on playing from his browser, and that a
 *     third tab watching the room, on a phone, shows the same game as Ben's
 *     (the same money for each player, the robot on each bot, and a page that
 *     doesn't scroll).
 *   - The admin page (docs/ADMIN.md), opened with its key, must show this game
 *     with the same money, on a computer and a phone, and Ann as out of it.
 *   - Ben's device loses its network for a moment. His page must say so at once,
 *     not when the silence is noticed, and be back as soon as it returns.
 *   - At the end the server is stopped and started again, which clears its
 *     memory. Ben's page must come back to the saved game by itself, and the
 *     game must go on from the same move.
 * Exits with 1 if anything is wrong.
 *
 * Options:
 *   --seconds <n>   how long to play before the host's tab closes (default 50);
 *                   the check then plays on for as long again
 *   --keep          leave the screenshots in the scratch folder
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { LINES } from "../shared/src/bots/chat.js";
import { OFFERED_THEMES } from "../shared/src/themes.js";
import { Devtools, answerCounted, PLAY_STEP, buildGame, findChrome, reachable, sleep, start, startGame, stop, stopAll, waitFor } from "./browserTools.js";
import { pretendVoice } from "./pretendVoice.js";

const { values: options } = parseArgs({
  options: { seconds: { type: "string", default: "50" }, keep: { type: "boolean", default: false } },
});
const seconds = Number(options.seconds);
if (!(seconds >= 10)) {
  console.error("--seconds must be at least 10");
  process.exit(2);
}

const root = resolve(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "online-check-"));
const PAGE_PORT = 5176;
const DEBUG_PORT = 9334;
const SESSION_KEY = "boardgame.online";
const BOTS = 3;
/** The board Ann picks: the last one offered, so not the one a room starts with once there are more. */
const BOARD = OFFERED_THEMES.at(-1)!;
const ADMIN_KEY = "only-for-the-checks-on-this-computer-admin";
/** The lines a bot can say, as patterns (a slot matches anything). */
const BOT_LINES = Object.values(LINES)
  .flat()
  .map((line) => new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{(name|tile|amount|jail|the jail)\\\}/g, ".+")}$`));
const ARE_YOU_A_BOT = "yep, I'm a bot 🤖";
/** The most often bots may speak: one line per room in 20 s, one per bot in 60 s (a little less is allowed, for the time it takes to see a line). */
const ROOM_GAP_SEEN_MS = 17_000;
const BOT_GAP_SEEN_MS = 55_000;

const problems: string[] = [];
const problem = (message: string): void => {
  if (!problems.includes(message)) problems.push(message);
};
const log = (message: string): void => console.log(message);
/** The connection is cut on purpose: a browser reports each failed try to connect. */
let cutOff = false;

/** What a tab has kept of its room and game (`onlineSession.ts`), or null. */
interface Kept {
  room: { code: string; botRunner?: string; seats: Array<{ id: string; name: string; bot?: true }> };
  seatId: string;
  token: string;
  game: { moves: Array<{ seq: number; playerId: string }> } | null;
}

/** The players' cards: beside the board on a computer, along the top on a phone. */
const PAGE_STATE = `(() => ({
  quiet: !document.querySelector(".action-bar[data-busy], .action-bar .roll-button[disabled]") && !document.querySelector(".dialog-backdrop"),
  cards: [...document.querySelectorAll(".players .player, .phone-player")].map((el) => ({
    name: el.querySelector(".player__name, .phone-player__name")?.textContent ?? "",
    cash: [...(el.querySelector(".player__cash, .phone-player__cash")?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim(),
    bot: !!el.querySelector(".bot-mark"),
  })),
}))()`;

/** Types into a React input: sets the value the way a keyboard would, so the page's state follows. */
const typeInto = (selector: string, text: string) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

/** Presses the first visible button whose text is `text`, inside `within`. */
const pressButton = (text: string, within = "body") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}) && !b.disabled && b.offsetParent !== null);
  found?.click();
  return !!found;
})()`;

interface Tab {
  name: string;
  id: string;
  page: Devtools;
  closed: boolean;
  phone: boolean;
}

async function openTab(name: string, phone = false): Promise<Tab> {
  const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" });
  const target = (await response.json()) as { id: string; webSocketDebuggerUrl: string };
  const page = await Devtools.connect(target.webSocketDebuggerUrl, scratch);
  const tab: Tab = { name, id: target.id, page, closed: false, phone };
  page.listeners.push((method, params) => {
    if (tab.closed) return;
    if (method === "Runtime.exceptionThrown") problem(`${name}: script error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      problem(`${name}: console error: ${params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    }
    if (cutOff && method === "Log.entryAdded" && String(params.entry.text).includes("WebSocket connection to")) return;
    if (method === "Log.entryAdded" && params.entry.level === "error") problem(`${name}: browser error: ${params.entry.text} ${params.entry.url ?? ""}`);
  });
  await Promise.all(["Runtime", "Log", "Page"].map((domain) => page.send(`${domain}.enable`)));
  await page.send("Emulation.setDeviceMetricsOverride", phone ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  if (phone) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  return tab;
}

async function closeTab(tab: Tab): Promise<void> {
  tab.closed = true;
  tab.page.close();
  await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/close/${tab.id}`);
}

const kept = async (tab: Tab): Promise<Kept | null> => {
  const raw = await tab.page.evaluate<string | null>(`sessionStorage.getItem(${JSON.stringify(SESSION_KEY)})`);
  return raw ? (JSON.parse(raw) as Kept) : null;
};

type Card = { name: string; cash: string; bot: boolean };
const cardsOf = async (tab: Tab) => tab.page.evaluate<{ quiet: boolean; cards: Card[] }>(PAGE_STATE);

/** The chat lines a tab shows, oldest first. */
const chatOf = (tab: Tab) =>
  tab.page.evaluate<Array<{ name: string; text: string; mine: boolean }>>(
    `[...document.querySelectorAll(".chat__line")].map((el) => ({ name: el.querySelector(".chat__name")?.textContent ?? "", text: el.querySelector(".chat__text")?.textContent ?? "", mine: el.classList.contains("chat__line--mine") }))`,
  );

/** Writes a line in the room chat, as a person would. */
async function write(tab: Tab, text: string): Promise<void> {
  await tab.page.evaluate(typeInto(".chat__input", text));
  await sleep(100);
  await tab.page.evaluate(`document.querySelector(".chat__send[aria-label=Send]").click()`);
}

/** Whether two tabs show the same money for each player, after both have been quiet for a moment (null: not quiet). */
async function sameScreens(a: Tab, b: Tab): Promise<{ same: boolean; a: Card[]; b: Card[] } | null> {
  const first = [await cardsOf(a), await cardsOf(b)];
  await sleep(1200);
  const again = [await cardsOf(a), await cardsOf(b)];
  if (!first.concat(again).every((s) => s.quiet) || JSON.stringify(first) !== JSON.stringify(again)) return null;
  // A tab with no player cards isn't showing the game at all: say what it shows instead.
  for (const [i, tab] of [a, b].entries()) {
    if (again[i]!.cards.length === 0) {
      const page = await tab.page.evaluate<string>(`document.body.innerText.replace(/\\s+/g, " ").slice(0, 200)`);
      await tab.page.screenshot(`no-players-${tab.name}`);
      problem(`${tab.name} shows no players. The page says: "${page}"`);
      return null;
    }
  }
  // A phone calls the player it plays "You": compare the money and the robots, not the names.
  const money = (cards: Card[]) => JSON.stringify(cards.map(({ cash, bot }) => ({ cash, bot })));
  return { same: money(again[0]!.cards) === money(again[1]!.cards), a: again[0]!.cards, b: again[1]!.cards };
}

/** Opens the admin page as its owner does: it must show this game as Ben's screen does. */
async function checkAdmin(site: string, code: string, ben: Tab, annOut: boolean): Promise<void> {
  const admin = await openTab("Admin");
  await admin.page.send("Page.navigate", { url: `${site}/admin/live` });
  await waitFor("the admin page to ask for its key", () => admin.page.evaluate<boolean>(`!!document.querySelector(".admin__login input")`));
  if (await admin.page.evaluate<boolean>(`document.body.innerText.includes(${JSON.stringify(code)})`)) problem("The admin page shows a room before the key is given");
  await admin.page.evaluate(typeInto(".admin__login input", ADMIN_KEY));
  await waitFor("the button", () => admin.page.evaluate<boolean>(pressButton("Open the dashboard")));
  const room = `.admin__room[aria-label="Room ${code}"]`;
  const rows = () =>
    admin.page.evaluate<Array<{ name: string; words: string; money: string }>>(
      `[...document.querySelectorAll(${JSON.stringify(`${room} tbody tr`)})].map((row) => ({ name: row.querySelector("strong").textContent, words: [...row.querySelectorAll("small")].at(-1).textContent, money: row.cells[1]?.textContent ?? "" }))`,
    );
  await waitFor("the admin page to show the game", async () => (await rows()).length === 2 + BOTS);
  let seen: unknown;
  // Its numbers are up to 5 s old, and the bots go on playing meanwhile.
  const same = async () => {
    const [shown, { cards }] = [await rows(), await cardsOf(ben)];
    seen = { shown, cards };
    return shown.every(({ name, money }) => money === "" || cards.some((card) => card.name.startsWith(name) && card.cash === money));
  };
  await waitFor("the admin page to show the money Ben sees", same, 40_000).catch((error: Error) => problem(`${error.message}: ${JSON.stringify(seen)}`));
  const words = (await rows()).map((row) => row.words);
  if (words.filter((one) => one.startsWith("Bot")).length !== BOTS) problem(`The admin page doesn't mark the ${BOTS} bots: ${words}`);
  if (annOut && !/lost the connection/.test(words[0]!)) problem(`The admin page doesn't say why Ann is out: ${words[0]}`);
  for (const [name, width] of [["computer", 1280], ["phone", 360]] as const) {
    await admin.page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: width < 500 });
    await sleep(200);
    const wide = await admin.page.evaluate<number>("document.documentElement.scrollWidth");
    if (wide > width) problem(`The admin page is ${wide} px wide on a ${name} of ${width}`);
    await admin.page.screenshot(`admin-${name}`);
  }
  await admin.page.evaluate(`document.querySelector("[aria-label='Log out']").click()`);
  await waitFor("the admin page to forget the key", () => admin.page.evaluate<boolean>(`!!document.querySelector(".admin__login input") && !Object.values(sessionStorage).includes(${JSON.stringify(ADMIN_KEY)})`), 3000).catch((error: Error) => problem(error.message));
  await closeTab(admin);
  log("  the admin page shows the same game");
}

async function main(): Promise<void> {
  log("Building the game…");
  await buildGame(root, scratch);

  log("Starting the game and Chrome…");
  const game = await startGame(root, scratch, PAGE_PORT, { ADMIN_KEY });
  const voice = join(scratch, "voice.wav");
  writeFileSync(voice, pretendVoice());
  start(findChrome(), [
    "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--window-size=1280,900",
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${voice}`,
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(scratch, "profile")}`, "about:blank",
  ], root);
  await waitFor("Chrome", reachable(`http://127.0.0.1:${DEBUG_PORT}/json/version`));
  const site = `http://127.0.0.1:${PAGE_PORT}`;

  // ---- Ann opens a room for six and adds three bots ----
  const ann = await openTab("Ann");
  await ann.page.send("Page.navigate", { url: `${site}/` });
  await waitFor("the home page", () => ann.page.evaluate<boolean>(`!!document.querySelector(".home__play") && !document.querySelector(".home__play").disabled`));
  await ann.page.evaluate(typeInto(".home__start input", "Ann"));
  await ann.page.evaluate(pressButton("6", "[aria-label=Players]"));
  await ann.page.evaluate(pressButton("Create a room"));
  // Her first online game in this browser: the terms come first, and nothing happens until she accepts them.
  await waitFor("the terms", () => ann.page.evaluate<boolean>(`!!document.querySelector(".terms")`));
  if (await ann.page.evaluate<boolean>(pressButton("Accept and play", ".terms"))) problem("The terms can be accepted without ticking the box");
  await ann.page.evaluate(`document.querySelector(".terms__agree input").click()`);
  await waitFor("Accept and play", () => ann.page.evaluate<boolean>(pressButton("Accept and play", ".terms")));
  // Then whether we may count her when she comes back: nothing is kept before she answers, and after a no only the no.
  const keptAnswer = () => ann.page.evaluate<Array<[string, string]>>(`Object.entries(localStorage).filter(([key]) => /count|forget/.test(key))`);
  await waitFor("the question about counting", () => ann.page.evaluate<boolean>(`!!document.querySelector(".terms--counted")`));
  if ((await keptAnswer()).length > 0) problem(`Before an answer this is kept: ${JSON.stringify(await keptAnswer())}`);
  await answerCounted(ann.page, false);
  if (JSON.stringify(await keptAnswer()) !== '[["boardgame.counted","no"]]') problem(`After a no this is kept: ${JSON.stringify(await keptAnswer())}`);
  await waitFor("Ann's waiting room", () => ann.page.evaluate<boolean>(`!!document.querySelector(".room .room-code")`));
  const code = (await ann.page.evaluate<string>(`document.querySelector(".room .room-code").textContent`)).trim();
  log(`  room ${code}`);
  for (let i = 1; i <= BOTS; i++) {
    await ann.page.evaluate(`document.querySelector(".stage__add-bot")?.click()`);
    await waitFor(`bot ${i} in the room`, () => ann.page.evaluate<boolean>(`document.querySelectorAll(".stage__seat:not(.stage__seat--open) .bot-mark").length === ${i}`));
  }
  const seatsAnn = await ann.page.evaluate<string[]>(`[...document.querySelectorAll(".stage__seat:not(.stage__seat--open) .stage__name")].map((e) => e.textContent.trim())`);
  if (seatsAnn.length !== 1 + BOTS) problem(`The waiting room has ${seatsAnn.length} seats, expected ${1 + BOTS}`);
  if (new Set(seatsAnn.map((n) => n.toLowerCase())).size !== seatsAnn.length) problem(`Two seats have the same name: ${seatsAnn}`);

  // ---- Ann picks the board ----
  /** The board this tab's waiting room shows. */
  const roomBoard = (tab: Tab) => tab.page.evaluate<string>(`document.querySelector(".room-theme__picture strong")?.textContent ?? ""`);
  await ann.page.evaluate(`document.querySelector('.room-theme input[value="${BOARD.id}"]').click()`);
  await waitFor(`the ${BOARD.name} board in Ann's room`, async () => (await roomBoard(ann)) === BOARD.name).catch((error: Error) => problem(error.message));

  // ---- Ben joins by the link ----
  let ben = await openTab("Ben");
  await ben.page.send("Page.navigate", { url: `${site}/room/${code}` });
  await waitFor("the invitation", () => ben.page.evaluate<boolean>(`!!document.querySelector(".home__dialog--invite input")`));
  // Two words: one of the bots may be called Ben, and a name in the room is refused.
  await ben.page.evaluate(typeInto(".home__dialog--invite input", "Ben B"));
  // The button can be pressed once the page has connected.
  await waitFor("Ben's Join button", () => ben.page.evaluate<boolean>(pressButton("Join the room")));
  await waitFor("Ben in the room", () => ben.page.evaluate<boolean>(`!!document.querySelector(".room .room-code")`));
  const benSees = await ben.page.evaluate<number>(`document.querySelectorAll(".stage__seat:not(.stage__seat--open) .bot-mark").length`);
  if (benSees !== BOTS) problem(`Ben sees ${benSees} bots in the waiting room, expected ${BOTS}`);
  if ((await roomBoard(ben)) !== BOARD.name) problem(`Ben's waiting room shows the ${await roomBoard(ben)} board, not ${BOARD.name}`);
  if (await ben.page.evaluate<boolean>(`!!document.querySelector(".room-theme input")`)) problem("Ben, who is not the host, is offered to pick the board");
  if (await ben.page.evaluate<boolean>(`!!document.querySelector(".stage__add-bot, .stage__remove")`)) problem("Ben, who is not the host, is offered to add or remove a bot");

  // ---- Ben closes his tab and opens the site again: the page offers his seat (issue #219) ----
  const offerOf = (tab: Tab) => tab.page.evaluate<string | null>(`document.querySelector(".resume-offer")?.textContent.replace(/\\s+/g, " ").trim() ?? null`);
  const benSeat = (await kept(ben))!.seatId;
  const benToken = (await kept(ben))!.token;
  const annOffer = await ann.page.evaluate<boolean>(`!!document.querySelector(".resume-offer")`);
  if (annOffer) problem("Ann's own tab, which has her seat open, is offered a seat to go back to");
  await closeTab(ben);
  await sleep(1000);
  ben = await openTab("Ben");
  await ben.page.send("Page.navigate", { url: `${site}/` });
  await waitFor("the home page offering Ben's seat", async () => (await offerOf(ben)) !== null, 15_000).catch((error: Error) => problem(error.message));
  const offer = await offerOf(ben);
  if (offer && !(offer.includes("Go back to your game") && offer.includes(code))) problem(`Ben's closed tab is offered the wrong thing: "${offer}"`);
  if (await ben.page.evaluate<boolean>(`!!document.querySelector(".room .room-code")`)) problem("The reopened page took Ben's seat without being asked");
  await waitFor("the Go back button", () => ben.page.evaluate<boolean>(pressButton("Go back to your game")));
  await waitFor("Ben back in the room", () => ben.page.evaluate<boolean>(`!!document.querySelector(".room .room-code")`));
  const back = await kept(ben);
  if (back?.seatId !== benSeat || back?.token !== benToken) problem("Ben came back to a different seat than he had");
  const afterSeats = await ben.page.evaluate<number>(`document.querySelectorAll(".stage__seat:not(.stage__seat--open) .stage__name").length`);
  if (afterSeats !== 2 + BOTS) problem(`After Ben came back the room has ${afterSeats} seats, expected ${2 + BOTS}`);
  log("  Ben closed his tab, opened the site again and took his seat back");

  // ---- Both join the live chat, and hear each other ----
  /** Who is in the live chat as this tab shows it, and whether it is in it itself. */
  const callOf = (tab: Tab) => tab.page.evaluate<{ joined: boolean; people: string }>(
    `({ joined: !!document.querySelector(".call--in"), people: [...document.querySelectorAll(".call__name")].map((el) => el.textContent).sort().join() })`,
  );
  const hears = (tab: Tab, name: string) => tab.page.evaluate<boolean>(`!!document.querySelector('.call__person[data-speaking][data-link="ok"][title^="${name}:"]')`);
  for (const tab of [ann, ben]) if (!(await tab.page.evaluate<boolean>(pressButton("Join live chat")))) problem(`${tab.name} is offered no live chat`);
  // Each on its own: they needn't speak at the same moment.
  const heard = await Promise.all(
    ([[ann, "Ben B"], [ben, "Ann"]] as const).map(([tab, name]) =>
      waitFor(`${tab.name} to hear ${name} in the live chat`, () => hears(tab, name), 15_000).then(
        () => true,
        (error: Error) => (problem(error.message), false),
      ),
    ),
  );
  if (heard.every(Boolean)) log("  Ann and Ben hear each other in the live chat");

  // ---- Ann starts the game ----
  await waitFor("Ann's Start button", () => ann.page.evaluate<boolean>(`!!document.querySelector(".room__start:not([disabled])")`));
  await ann.page.evaluate(`document.querySelector(".room__start").click()`);
  await waitFor("the game on both screens", async () => (await ann.page.evaluate<boolean>(`!!document.querySelector(".players .player")`)) && (await ben.page.evaluate<boolean>(`!!document.querySelector(".players .player")`)));
  const annKept = (await kept(ann))!;
  const benKept = (await kept(ben))!;
  const botIds = annKept.room.seats.filter((s) => s.bot).map((s) => s.id);
  const botNames = annKept.room.seats.filter((s) => s.bot).map((s) => s.name);
  if (annKept.room.botRunner !== annKept.seatId) problem("The host isn't the bot runner at the start");
  log(`  started: ${annKept.room.seats.map((s) => s.name + (s.bot ? " (bot)" : "")).join(", ")}`);
  for (const tab of [ann, ben]) {
    const marks = await tab.page.evaluate<number>(`document.querySelectorAll(".players .player .bot-mark").length`);
    if (marks !== BOTS) problem(`${tab.name}'s player cards have ${marks} robot marks, expected ${BOTS}`);
  }

  /** The board a tab's game is on, as the page is drawn. */
  const playedOn = (tab: Tab) => tab.page.evaluate<string>(`document.documentElement.dataset.theme + (document.documentElement.dataset.lobby === undefined ? "" : " (the lobby)")`);
  for (const tab of [ann, ben]) if ((await playedOn(tab)) !== BOARD.id) problem(`${tab.name}'s game is drawn in ${await playedOn(tab)}, not ${BOARD.id}`);
  await ben.page.send("Page.reload");
  await waitFor("Ben's game after a reload", () => ben.page.evaluate<boolean>(`!!document.querySelector(".players .player")`), 15_000);
  if ((await playedOn(ben)) !== BOARD.id) problem(`After a reload Ben's game is drawn in ${await playedOn(ben)}, not ${BOARD.id}`);
  // A reload ends the live chat: Ben joins it again.
  await waitFor("Ben's Join live chat after a reload", () => ben.page.evaluate<boolean>(pressButton("Join live chat")), 10_000).catch((error: Error) => problem(error.message));
  await waitFor("Ann to hear Ben again after his reload", () => hears(ann, "Ben B"), 15_000).catch((error: Error) => problem(error.message));
  log(`  both play on the ${BOARD.name} board, as Ann chose, also after a reload`);

  // ---- Play: both people press their buttons; the screens must agree ----
  const botMoves = async (tab: Tab) => ((await kept(tab))?.game?.moves ?? []).filter((m) => botIds.includes(m.playerId)).length;
  /** When each bot line was first seen, by Ben's tab, for the limits. */
  const seenLines: Array<{ at: number; name: string; text: string }> = [];
  const noteChat = async (tab: Tab) => {
    // The chat only grows, so a new line is whatever comes after the ones already noted.
    const lines = (await chatOf(tab)).filter((l) => botNames.includes(l.name));
    while (seenLines.length < lines.length) seenLines.push({ at: Date.now(), ...lines[seenLines.length]! });
  };
  const play = async (tabs: Tab[], ms: number, agree: [Tab, Tab] | null, until: () => Promise<boolean> = async () => false): Promise<void> => {
    const end = Date.now() + ms;
    let lastCheck = 0;
    while (Date.now() < end && !(await until())) {
      for (const tab of tabs) {
        const did = await tab.page.evaluate<string>(PLAY_STEP);
        if (did.startsWith("BOT-TURN-BUTTONS")) problem(`${tab.name}: a bot's turn shows buttons: ${did.slice(18)}`);
      }
      if (tabs.includes(ben)) await noteChat(ben);
      if (agree && Date.now() - lastCheck > 4000) {
        lastCheck = Date.now();
        const result = await sameScreens(agree[0], agree[1]);
        if (result && !result.same) problem(`${agree[0].name} and ${agree[1].name} show different games: ${JSON.stringify(result.a)} vs ${JSON.stringify(result.b)}`);
      }
      await sleep(150);
    }
  };
  log(`Playing for ${seconds} s…`);
  await play([ann, ben], seconds * 1000, [ann, ben]);
  const before = { ann: await botMoves(ann), ben: await botMoves(ben) };
  log(`  bot moves so far: ${before.ann} (Ann's tab), ${before.ben} (Ben's tab)`);
  if (before.ann < 2) problem(`The bots made only ${before.ann} moves in ${seconds} s`);
  if (before.ann !== before.ben) problem(`Ann's tab has ${before.ann} bot moves and Ben's ${before.ben}`);
  await ann.page.screenshot("before-close");

  // ---- Ben asks whether they are bots: a bot answers, in its own words ----
  const answered = async (): Promise<boolean> => (await chatOf(ben)).some((l) => botNames.includes(l.name) && l.text === ARE_YOU_A_BOT);
  await write(ben, "are you a bot?");
  await play([ann, ben], 35000, null, answered);
  if (!(await answered())) problem(`Asked "are you a bot?", no bot said "${ARE_YOU_A_BOT}" within 35 s`);
  else log(`  "are you a bot?" was answered by ${(await chatOf(ben)).find((l) => l.text === ARE_YOU_A_BOT)!.name}`);

  // ---- Ann's tab closes, on a bot's turn: Ben takes over the bots ----
  await play([ann, ben], 60000, [ann, ben], () => ann.page.evaluate<boolean>(`!!document.querySelector(".player--current .bot-mark")`));
  log("Closing Ann's tab (the bot runner)…");
  await noteChat(ben);
  await closeTab(ann);
  await waitFor("Ben to become the bot runner", async () => (await kept(ben))?.room.botRunner === benKept.seatId, 15000).catch(() =>
    problem("Ben did not become the bot runner after the host's tab closed"),
  );

  await waitFor("Ann to be out of the live chat", async () => (await callOf(ben)).people === "You").catch((error: Error) => problem(error.message));

  const watcher = await openTab("Watcher", true);
  await watcher.page.send("Page.navigate", { url: `${site}/room/${code}` });
  // (This browser has Ann's seat, whose tab just closed: the invitation to her own room offers it too, beside "watch it".)
  await waitFor("the invitation for the watcher", () => watcher.page.evaluate<boolean>(`!!document.querySelector(".home__dialog--invite .front__note .text-button:not(:disabled)")`));
  // The page is there before the server has said that the seat is free.
  await waitFor("the offer of Ann's seat", async () => (await offerOf(watcher))?.includes("Ann") === true, 15_000).catch(() => problem("The invitation to Ann's room, opened in the browser her tab closed in, doesn't offer her seat"));
  await watcher.page.evaluate(`document.querySelector(".home__dialog--invite .front__note .text-button").click()`);
  await waitFor("the watcher to see the game", () => watcher.page.evaluate<boolean>(`!!document.querySelector(".players .player, .phone-player")`));

  // The new runner's bots chat too.
  const answeredBefore = (await chatOf(ben)).filter((l) => l.text === ARE_YOU_A_BOT).length;
  await write(ben, "hey, are you a bot?");
  // The answer may wait for the room's 20 s gap after the last bot line.
  await play([ben], 35000, [ben, watcher], async () => (await chatOf(ben)).filter((l) => l.text === ARE_YOU_A_BOT).length > answeredBefore);
  if ((await chatOf(ben)).filter((l) => l.text === ARE_YOU_A_BOT).length <= answeredBefore) problem("After the host's tab closed, no bot answered \"are you a bot?\" from the new runner's browser");

  // Ann's own turn waits 30 s for her to come back, then she is taken out of the game: the bots must play on after that too.
  const MOVES_AFTER = 8;
  // Usually 45 to 105 s: the wait for Ann, and bots that think for up to 15 s before a move.
  const LONGEST_S = 200;
  log(`Playing on with only Ben and the bots, until the bots have made ${MOVES_AFTER} more moves (at most ${LONGEST_S} s)…`);
  const mid = await botMoves(ben);
  const started = Date.now();
  await play([ben], LONGEST_S * 1000, [ben, watcher], async () => (await botMoves(ben)) - mid >= MOVES_AFTER);
  const after = (await botMoves(ben)) - mid;
  log(`  bot moves after the close: ${after} in ${Math.round((Date.now() - started) / 1000)} s`);
  if (after < MOVES_AFTER) {
    const last = ((await kept(ben))?.game?.moves ?? []).slice(-6).map((move) => JSON.stringify((move as unknown as { action: unknown }).action));
    const shown = await ben.page.evaluate<string>(`document.querySelector(".action-bar")?.innerText.replace(/\\s+/g, " ").slice(0, 200) ?? ""`);
    problem(`After the host's tab closed the bots made only ${after} moves in ${LONGEST_S} s: they did not go on playing. The page says "${shown}"; the last moves: ${last.join(" ")}`);
  }
  const left = await kept(ben);
  const annOut = await ben.page.evaluate<boolean>(`!![...document.querySelectorAll(".players .player--bankrupt .player__name")].find((e) => e.textContent.includes("Ann"))`);
  log(`  Ann ${annOut ? "was taken out of the game by the server's clock" : "is still in the game"}`);
  if (left?.room.botRunner !== benKept.seatId) problem("Ben is not the bot runner at the end");

  // The watcher's game is Ben's game.
  await sleep(2000);
  const last = await sameScreens(ben, watcher);
  if (last && !last.same) problem(`Ben and the watcher show different games at the end: ${JSON.stringify(last.a)} vs ${JSON.stringify(last.b)}`);
  // The phone watcher: every bot has its robot, and the page fits the screen.
  const phoneMarks = await watcher.page.evaluate<number>(`[...document.querySelectorAll(".phone-player .bot-mark")].filter((el) => el.getClientRects().length > 0).length`);
  if (phoneMarks !== BOTS) problem(`The phone shows ${phoneMarks} robot marks on the players, expected ${BOTS} (with five players the pills have no room for names)`);
  const fit = await watcher.page.evaluate<{ high: number; wide: number; h: number; w: number; phone: boolean }>(`({ high: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: innerHeight, w: innerWidth, phone: !!document.querySelector(".game--phone") })`);
  if (!fit.phone) problem("The watching tab doesn't use the phone layout");
  if (fit.high > fit.h + 1 || fit.wide > fit.w + 1) problem(`On the phone the page scrolls: it is ${fit.wide} × ${fit.high} on a ${fit.w} × ${fit.h} screen`);
  log(`  Ben's tab has ${(await kept(ben))?.game?.moves.length ?? 0} moves`);
  await noteChat(ben);
  const botLines = await chatOf(ben).then((lines) => lines.filter((l) => botNames.includes(l.name)));
  log(`  bot chat lines: ${botLines.length}: ${botLines.map((l) => `${l.name}: ${l.text}`).join(" | ")}`);
  for (const line of botLines) if (!BOT_LINES.some((pattern) => pattern.test(line.text))) problem(`A bot said something that is not in its book: "${line.text}"`);
  for (const line of botLines) if (line.text.includes("are you a bot")) problem(`A bot repeated what a person wrote: "${line.text}"`);
  // Bot lines never come closer than the room's gap (a little less is allowed for the time it takes to notice a line).
  for (let i = 1; i < seenLines.length; i++) {
    const apart = seenLines[i]!.at - seenLines[i - 1]!.at;
    if (apart < ROOM_GAP_SEEN_MS) problem(`Two bot lines ${Math.round(apart / 1000)} s apart: "${seenLines[i - 1]!.text}" and "${seenLines[i]!.text}"`);
  }
  for (const name of botNames) {
    const own = seenLines.filter((l) => l.name === name);
    for (let i = 1; i < own.length; i++) if (own[i]!.at - own[i - 1]!.at < BOT_GAP_SEEN_MS) problem(`${name} spoke twice within ${Math.round((own[i]!.at - own[i - 1]!.at) / 1000)} s`);
  }
  await checkAdmin(site, code, ben, annOut);

  await ben.page.screenshot("end-ben");
  await watcher.page.screenshot("end-watcher");
  await closeTab(watcher);

  const lostBanner = () => ben.page.evaluate<boolean>(`!![...document.querySelectorAll(".banner")].find((el) => /connection/i.test(el.textContent))`);

  // ---- Ben's network goes away for a moment ----
  const network = (offline: boolean) => ben.page.send("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  cutOff = true;
  await network(true);
  await waitFor("Ben's page to say at once that the connection is lost", lostBanner, 3000);
  await sleep(2000);
  await network(false);
  await waitFor("Ben's page to be back after the network returned", async () => !(await lostBanner()), 5000);
  cutOff = false;
  const inCall = async () => (await callOf(ben)).joined && (await callOf(ben)).people === "You";
  await waitFor("Ben to be back in the live chat after the network returned", inCall, 5000).catch((error: Error) => problem(error.message));
  log("  Ben's network went away and came back");

  // ---- The server restarts: Ben's page comes back to the game ----
  log("Restarting the server…");
  const movesOf = async () => (await kept(ben))?.game?.moves.length ?? 0;
  const [movesBefore, botsBefore] = [await movesOf(), await botMoves(ben)];
  cutOff = true;
  stop(game);
  await waitFor("Ben's page to say the connection is lost", lostBanner);
  await startGame(root, scratch, PAGE_PORT, { ADMIN_KEY });
  await waitFor("Ben's page to be back in the game", async () => !(await lostBanner()));
  cutOff = false;
  await waitFor("Ben to be back in the live chat after the server restarted", inCall, 10_000).catch((error: Error) => problem(error.message));
  await play([ben], 60_000, null, async () => (await botMoves(ben)) >= botsBefore + 2);
  const [movesNow, botsNow] = [await movesOf(), await botMoves(ben)];
  log(`  Ben's tab had ${movesBefore} moves before the restart and has ${movesNow} now`);
  if (movesNow <= movesBefore || botsNow < botsBefore + 2) problem(`After the server restarted the game did not go on (${movesBefore} moves before, ${movesNow} after)`);
  if ((await kept(ben))?.room.code !== code) problem("After the server restarted Ben is not in the same room");
}

try {
  await main();
} catch (error) {
  problem(`The check could not run: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  stopAll();
  if (!options.keep) rmSync(scratch, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.log(`\nProblems (${problems.length}):`);
  for (const message of problems) console.log(`  ✗ ${message}`);
  if (options.keep) console.log(`\nFiles kept in ${scratch}`);
  console.log("\nOnline check: FAILED");
  process.exit(1);
}
console.log("\nOnline check: all passed");
