/**
 * The Worker check: `npm run check:worker` (about 30 s).
 *
 * Runs the game as it goes live, the built page and server in Cloudflare's own
 * runtime on this computer, and talks to it over real WebSockets with the
 * page's own connection. The tests in server/ cover the game server itself, in
 * memory; this covers what only the real thing shows: which addresses give the
 * page and which the server, what a shared link shows, the game version in both, old pages and other
 * websites refused, the admin page only with its key, a voice message whole at the other end, a report passed on, and rooms and a
 * game still there after the server restarts, or brought back by a browser when
 * they weren't saved, and the stats database (D1) on this computer.
 * Exits with 1 if anything is wrong.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { Connection } from "../client/src/connection.js";
import { readJpeg } from "../client/src/linkPreview/jpeg.js";
import { PICTURE_SIZE, SITE, WORDS, type Kind } from "../client/src/linkPreview/linkPreview.js";
import { readTags } from "../client/src/linkPreview/readTags.js";
import { WRONG_CODES } from "../server/src/addresses.js";
import type { CountriesAnswer, GamesAnswer, LinksAnswer, LiveAnswer, OneRoomAnswer, BoardAnswer, PostLink, ReturningAnswer, ServerAnswer, VisitsAnswer } from "../server/src/adminApi.js";
import { MAX_VOICE_BYTES, OLD_VERSION, SOCKET_PATH, WELCOME, type ChatMessage, type GameStart, type Move } from "../shared/src/index.js";
import { buildGame, forgetSaved, startGame, stop, stopAll, waitFor } from "./browserTools.js";
import { gameVersion } from "./gameVersion.js";

const root = resolve(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "worker-check-"));
const PORT = 5177;
const site = `http://127.0.0.1:${PORT}`;
/** What a browser sends for an address typed in it; Cloudflare answers those with the page unless the Worker comes first. */
const AS_A_BROWSER = { Accept: "text/html", "Sec-Fetch-Mode": "navigate" };
/** Stands in for Discord: what players' reports arrive as. */
const reports: Array<{ path: string; body: string }> = [];
const discord = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    reports.push({ path: request.url!, body });
    response.end("{}");
  });
});
const problems: string[] = [];
const connections: Connection[] = [];

function check(what: string, ok: boolean, found?: unknown): void {
  console.log(`  ${ok ? "✓" : "✗"} ${what}`);
  if (!ok) problems.push(found === undefined ? what : `${what}: ${JSON.stringify(found)}`);
}

/** `more`: said besides, as `&ref=fb-a-01`. */
function open(version: string, more = ""): Connection {
  const connection = new Connection({
    // Stands in for Cloudflare, which writes the first on every request, over a visitor's own. The second is a lie.
    open: () => new WebSocket(`ws://127.0.0.1:${PORT}${SOCKET_PATH}?version=${version}&device=phone&page=home${more}`, { headers: { "CF-IPCountry": "LK", "X-Player-Country": "QZ" } } as never),
    retryMs: 200,
    longestRetryMs: 500,
  });
  connections.push(connection);
  connection.connect();
  return connection;
}

const ADMIN_KEY = "only-for-the-checks-on-this-computer-admin";
/** Asks as the admin page does. */
const askLive = (key?: string, method = "GET"): Promise<Response> => ask("live", key, method);
const ask = (what: string, key?: string, method = "GET"): Promise<Response> =>
  fetch(`${site}/admin/api/${what}`, { method, headers: { ...AS_A_BROWSER, ...(key === undefined ? {} : { Authorization: `Bearer ${key}` }) } });

/** Everything in the stats database, as Cloudflare's runtime keeps it on this computer: a table's rows by its name. */
function statsInside(): Record<string, unknown[]> {
  const folder = join(scratch, "state", "v3", "d1", "miniflare-D1DatabaseObject");
  const file = existsSync(folder) && readdirSync(folder).find((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
  if (!file) return {};
  const database = new DatabaseSync(join(folder, file), { readOnly: true });
  try {
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'").all();
    return Object.fromEntries(tables.map(({ name }) => [String(name), database.prepare(`SELECT * FROM "${String(name)}"`).all().map((row) => ({ ...row }))]));
  } finally {
    database.close();
  }
}

/** The reply, if the request was accepted. */
function accepted<T extends { ok: boolean }>(reply: T): Extract<T, { ok: true }> {
  if (!reply.ok) throw new Error(`Refused: ${JSON.stringify(reply)}`);
  return reply as Extract<T, { ok: true }>;
}

/** The status of an upgrade request from a page of `origin`. */
const upgradeFrom = async (origin: string): Promise<number> => {
  const { request } = await import("node:http");
  return new Promise((done, fail) => {
    const asked = request(`${site}${SOCKET_PATH}`, {
      headers: { Origin: origin, Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==" },
    });
    asked.on("response", (response) => (response.resume(), done(response.statusCode!)));
    asked.on("upgrade", (response, socket) => (socket.destroy(), done(response.statusCode!)));
    asked.on("error", fail).end();
  });
};

async function main(): Promise<void> {
  console.log("Building the game and starting it…");
  await buildGame(root, scratch);
  await new Promise<void>((listening) => discord.listen(PORT + 2000, "127.0.0.1", listening));
  const vars = { REPORT_WEBHOOK_URL: `http://127.0.0.1:${PORT + 2000}/hook`, ADMIN_KEY };
  let game = await startGame(root, scratch, PORT, vars);
  const version = gameVersion();

  const health = (await (await fetch(`${site}/health`, { headers: AS_A_BROWSER })).json()) as { ok: boolean; version: string };
  check("/health answers with this build's game version", health.ok && health.version === version, health);
  const scripts = readdirSync(join(scratch, "page", "assets")).filter((file) => file.endsWith(".js"));
  check("the page has the same version", scripts.some((file) => readFileSync(join(scratch, "page", "assets", file), "utf8").includes(version)));
  const index = readFileSync(join(scratch, "page", "index.html"), "utf8");
  const invitation = readFileSync(join(scratch, "page", "room.html"), "utf8");
  const invitationTo = (code: string): string => invitation.replace(`"og:url" content="${SITE}/"`, `"og:url" content="${site}/room/${code}"`);
  for (const [path, page] of [["/", index], ["/room/KXBWQZ", invitationTo("KXBWQZ")], ["/room/kxbw/", invitationTo("KXBW")], ["/room/%22%3E", index], ["/admin", index], ["/admin/visitors", index]] as const) {
    const answer = await fetch(`${site}${path}`, { headers: AS_A_BROWSER });
    check(`${path} gives the page`, answer.status === 200 && (await answer.text()) === page, answer.status);
  }
  const besidesTags = (page: string): string => page.replace(/^\s*<meta (name|property)=.*\n/gm, "");
  check("a room link's page is the home page but for its preview", besidesTags(invitation) === besidesTags(index) && besidesTags(index).includes("<script"));
  for (const [kind, path] of [["home", "/"], ["room", "/room/KXBWQZ"]] as Array<[Kind, string]>) {
    // As WhatsApp and Facebook read a link: the page as it is sent, no scripts run, and only its beginning asked for.
    const answer = await fetch(`${site}${path}`, { headers: { "User-Agent": "facebookexternalhit/1.1", Accept: "*/*", Range: "bytes=0-524287" } });
    const tags = readTags(await answer.text());
    const tag = (what: string): string | undefined => tags.get(what);
    const shown = { title: tag("og:title"), description: tag("og:description") };
    check(`a link to ${path} says that this is its address`, tag("og:url") === (kind === "home" ? `${SITE}/` : `${site}${path}`), tag("og:url"));
    check(`a link to ${path} shows a title and a line`, answer.ok && JSON.stringify(shown) === JSON.stringify(WORDS[kind]) && tag("description") === shown.description && tag("twitter:card") === "summary_large_image", [answer.status, shown]);
    const address = tag("og:image") ?? "";
    const picture = await fetch(address.replace(SITE, site));
    const size = address.startsWith(`${SITE}/`) && picture.headers.get("Content-Type") === "image/jpeg" ? readJpeg(new Uint8Array(await picture.arrayBuffer())) : undefined;
    check("and a picture", size?.width === PICTURE_SIZE.width && size.height === PICTURE_SIZE.height, [address, picture.status, size]);
  }
  // What players download is what the page names, and what those files import: the admin page is in neither.
  const withAdmin = scripts.filter((file) => readFileSync(join(scratch, "page", "assets", file), "utf8").includes("/admin/api/"));
  check("the admin page is in a file of its own, which the game's page doesn't load", withAdmin.length === 1 && !index.includes(withAdmin[0]!), withAdmin);
  const adminSize = gzipSync(readFileSync(join(scratch, "page", "assets", withAdmin[0]!))).length;
  check(`the admin page stays small: ${Math.round(adminSize / 1000)} KB of at most 60 to download`, adminSize < 60_000);
  const built = await fetch(`${site}/assets/${scripts[0]}`);
  check("the browser may keep a built file", built.status === 200 && /immutable/.test(built.headers.get("Cache-Control") ?? ""), built.headers.get("Cache-Control"));
  for (const headers of [{}, AS_A_BROWSER]) {
    const missing = await fetch(`${site}/assets/from-an-older-build.webp`, { headers });
    check("a missing one is not found, and not kept", missing.status === 404 && missing.headers.get("Cache-Control") === "no-store", [missing.status, missing.headers.get("Cache-Control")]);
  }
  // The page and its files get these from client/public/_headers, the other answers from the Worker. Written out
  // here too, so that no rule is loosened, or lost, by a change that meant something else.
  const PAGE_POLICY = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "media-src 'self' blob:",
    "connect-src 'self' wss://spinit.komnlabs.com", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const answers: Array<[path: string, isPage: boolean]> = [["/", true], ["/room/KXBWQZ", true], [`/assets/${scripts[0]}`, true], ["/favicon.svg", true], ["/health", false], ["/assets/from-an-older-build.webp", false], [SOCKET_PATH, false], ["/admin/api/live", false]];
  for (const [path, isPage] of answers) {
    const { headers } = await fetch(`${site}${path}`, { headers: AS_A_BROWSER });
    const policy = headers.get("Content-Security-Policy") ?? "";
    const missing = [
      /(^|; )default-src 'none'(;|$)/.test(policy) || "nothing allowed by default",
      /(^|; )frame-ancestors 'none'(;|$)/.test(policy) || "no frames",
      !isPage || policy === PAGE_POLICY || `the page's rules, but: ${policy}`,
      headers.get("X-Frame-Options") === "DENY" || "X-Frame-Options",
      headers.get("X-Content-Type-Options") === "nosniff" || "X-Content-Type-Options",
      headers.get("Referrer-Policy") === "same-origin" || "Referrer-Policy",
      /^max-age=\d{8,}$/.test(headers.get("Strict-Transport-Security") ?? "") || "Strict-Transport-Security",
    ].filter((one) => one !== true);
    check(`${path.replace(scripts[0]!, "….js")} has the security headers`, missing.length === 0, missing);
  }
  check("this site's page may connect", (await upgradeFrom(site)) === 101);
  check("the Android and iPhone apps may connect", (await upgradeFrom("https://localhost")) === 101 && (await upgradeFrom("capacitor://localhost")) === 101);
  check("another website's page may not", (await upgradeFrom("https://example.com")) === 403);

  const old = open("an-older-version");
  const refusal = await new Promise<string>((done) => old.once("connect_error", ({ message }) => done(message)));
  check("a page with another version is told to reload", refusal === OLD_VERSION, refusal);

  const [ana, ben] = [open(version), open(version)];
  const created = accepted(await ana.emitWithAck("room:create", { name: "Ana", maxPlayers: 2, visibility: "private" }));
  const { code } = created.room;
  const joined = accepted(await ben.emitWithAck("room:join", { code, name: "Ben" }));

  const heard = new Promise<ChatMessage>((done) => ben.once("chat:message", done));
  const audio = new Uint8Array(MAX_VOICE_BYTES).map((_, i) => (i * 31) % 256);
  audio.set([0x1a, 0x45, 0xdf, 0xa3]); // how a WebM recording begins
  accepted(await ana.emitWithAck("chat:voice", { audio, mime: "audio/webm", ms: 900 }));
  const got = (await heard).voice?.audio;
  check("the largest voice message arrives whole", got instanceof ArrayBuffer && Buffer.from(got).equals(Buffer.from(audio)));

  accepted(await ana.emitWithAck("chat:send", { text: "something rude" }));
  accepted(await ben.emitWithAck("chat:report", { playerId: created.seatId, reason: "bullying", messageId: 2 }));
  check("a report reaches the team's channel", reports.length === 1 && reports[0]!.path === "/hook?wait=true" && /something rude/.test(reports[0]!.body), reports);

  const start = new Promise<GameStart>((done) => ben.once("game:started", done));
  const moves: Move[] = [];
  ben.on("game:move", (move) => moves.push(move));
  accepted(await ana.emitWithAck("game:start"));
  accepted(await ana.emitWithAck("game:move", { action: { type: "roll" } }));
  await waitFor("Ben to get Ana's move", async () => moves.length === 1);
  check("a move reaches the other player, signed", typeof moves[0]!.sig === "string" && moves[0]!.playerId === created.seatId, moves[0]);

  for (const [what, key] of [["no key", undefined], ["a wrong key", `${ADMIN_KEY}x`]] as const) {
    const answer = await askLive(key);
    check(`the open rooms are not shown for ${what}`, answer.status === 401 && !(await answer.text()).includes(code), answer.status);
  }
  const admin = await askLive(ADMIN_KEY);
  const live = (await admin.json()) as LiveAnswer;
  const shown = live.rooms.find((room) => room.code === code);
  check("they are for the admin key, with the game and its players", admin.status === 200 && live.connections === 2 && shown?.game?.round === 1 && shown.players.map((player) => player.name).join() === "Ana,Ben", live);
  const [oneGame, unopened, noKey] = await Promise.all([ask(`live/${code}`, ADMIN_KEY), ask("live/QQQQ", ADMIN_KEY), ask(`live/${code}`)]);
  const one = (await oneGame.json()) as OneRoomAnswer;
  check("one game can be opened with the key only, without what its dice come from", oneGame.status === 200 && one.room?.code === code && one.game?.players.length === 2 && !("rng" in one.game) && noKey.status === 401, one);
  check("and a room that isn't open is no error", unopened.status === 200 && ((await unopened.json()) as OneRoomAnswer).room === null, unopened.status);
  const countries = shown?.players.map((player) => player.country);
  check("with each player's country as Cloudflare says it, whatever a visitor writes", countries?.join() === "LK,LK", countries);
  check("and no browser keeps the answer", admin.headers.get("Cache-Control") === "no-store" && /json/.test(admin.headers.get("Content-Type") ?? ""), [...admin.headers]);
  check("the admin key changes no room and no game: it can only look at them", (await askLive(ADMIN_KEY, "POST")).status === 405);

  const cy = open(version);
  const waiting = accepted(await cy.emitWithAck("room:create", { name: "Cy", maxPlayers: 4, visibility: "public" }));
  accepted(await cy.emitWithAck("room:settings", { settings: { startingCash: 2000 } }));

  const restart = async (between = () => {}): Promise<void> => {
    stop(game);
    await waitFor("the connections to drop", async () => ![ana, ben, cy].some((one) => one.connected));
    between();
    game = await startGame(root, scratch, PORT, vars);
    await waitFor("the connections to return by themselves", async () => [ana, ben, cy].every((one) => one.connected));
  };

  // Each try on a new connection, saying it comes from somewhere else: what counts is CF-Connecting-IP. Not claimed
  // here, as only this computer's runtime would believe it: Cloudflare refuses a visitor who sends it (error 1000).
  const guess = (n: number): Promise<string> =>
    new Promise((done, fail) => {
      const headers = { "X-Player-Address": `198.51.100.${n}`, "X-Forwarded-For": `198.51.100.${n}` };
      const line = new WebSocket(`ws://127.0.0.1:${PORT}${SOCKET_PATH}?version=${version}`, { headers } as never);
      line.onerror = () => fail(new Error("A guess couldn't connect"));
      line.onmessage = ({ data }) => {
        if (data === WELCOME) return line.send(JSON.stringify(["room:watch", [{ code: "ZZZZZZ" }], 1]));
        line.close();
        done(JSON.parse(String(data))[1].error.code);
      };
    });
  const guesses: string[] = [];
  for (let n = 1; n <= WRONG_CODES.burst + 5; n++) guesses.push(await guess(n));
  check("wrong room codes are limited over all of an address's connections, whatever address they claim", guesses[0] === "not-found" && guesses.at(-1) === "too-many-guesses", guesses);

  console.log("Restarting the server…");
  await restart();
  const cyBack = await cy.emitWithAck("room:rejoin", { code: waiting.room.code, token: waiting.token, moves: 0 });
  check("a room whose game hasn't started is still there", cyBack.ok && cyBack.room.settings.startingCash === 2000 && !cyBack.room.started, cyBack);
  const benBack = await ben.emitWithAck("room:rejoin", { code, token: joined.token, moves: 1 });
  check("a game is still there, with its move", benBack.ok && JSON.stringify(benBack.game?.moves) === JSON.stringify(moves), benBack);
  const later = (await (await askLive(ADMIN_KEY)).json()) as LiveAnswer;
  const times = (answer: LiveAnswer) => answer.rooms.filter((room) => room.code === code).map(({ openedAt, game }) => [openedAt, game?.beganAt]);
  check("and the admin page still knows when it began", typeof times(later)[0]?.[1] === "number" && JSON.stringify(times(later)) === JSON.stringify(times(live)), [times(live), times(later)]);
  const anaBack = await ana.emitWithAck("room:rejoin", { code, token: created.token, moves: 1 });
  check("and both players are back in it", anaBack.ok && anaBack.room.away.length === 0, anaBack);

  console.log("Restarting it with nothing saved…");
  const backup = { room: joined.room, seatId: joined.seatId, token: joined.token, game: { start: await start, moves: moves.slice(0, 1) } };
  await restart(() => forgetSaved(scratch));
  const rejoined = await ben.emitWithAck("room:rejoin", { code, token: joined.token });
  check("the server has forgotten the room", !rejoined.ok && rejoined.error.code === "not-found", rejoined);
  const forged = await ana.emitWithAck("room:restore", { ...backup, seatId: created.seatId });
  check("a copy with someone else's seat is refused", !forged.ok && forged.error.code === "bad-copy", forged);
  const restored = await ben.emitWithAck("room:restore", backup);
  check("a player's own copy brings the game back", restored.ok && restored.room.code === code && restored.game?.moves.length === 1, restored);
  const back = await ana.emitWithAck("room:restore", { ...backup, seatId: created.seatId, token: created.token });
  check("and the other player is back in it", back.ok && back.room.away.length === 0, back);

  // Two who agreed that we count them when they come back; Ben changes his mind.
  const [anasNumber, bensNumber] = ["a1".repeat(16), "b2".repeat(16)];
  ana.emit("player:counted", anasNumber);
  ben.emit("player:counted", bensNumber);
  const players = () => statsInside().players ?? [];
  accepted(await ben.emitWithAck("room:leave"));
  accepted(await cy.emitWithAck("room:create", { name: "Cy", maxPlayers: 4, visibility: "public" }));
  await waitFor("the stats database to be tried", async () => ((await (await askLive(ADMIN_KEY)).json()) as LiveAnswer).stats !== "unknown");
  const { stats } = (await (await askLive(ADMIN_KEY)).json()) as LiveAnswer;
  check("the stats database works", stats === "working", stats);
  const change = (what: string, method: string, sent?: object, key: string | undefined = ADMIN_KEY) =>
    fetch(`${site}/admin/api/${what}`, { method, headers: { ...AS_A_BROWSER, Authorization: `Bearer ${key}` }, ...(sent && { body: JSON.stringify(sent) }) });
  const made = await change("links", "POST", { place: "facebook", name: "Group A" });
  const link = (await made.json()) as PostLink;
  check("a link for a post can be made with the key only", made.status === 200 && link.code === "fb-a-01" && (await change("links", "POST", { place: "facebook", name: "Group A" }, "x")).status === 401, link);
  const other = (await (await change("links", "POST", { place: "reddit", name: "Group A" })).json()) as PostLink;
  const byPost = open(version, `&ref=${link.code}`);
  await waitFor("the visit by the link", async () => byPost.connected);
  for (const connection of connections) connection.disconnect();
  const forgetful = open(version);
  const forgotten = await Promise.race([forgetful.emitWithAck("player:forget", bensNumber), new Promise((done) => setTimeout(done, 25_000, "no answer"))]);
  check("one who no longer wants to be counted is forgotten, and hears so", JSON.stringify(forgotten) === JSON.stringify({ ok: true }) && players().length === 1, [forgotten, players()]);
  forgetful.disconnect();
  check("the visitors are not shown without the key", (await ask("visits?days=7")).status === 401);
  const opened = () => (statsInside().day_counts ?? []).filter((row) => (row as { what: string }).what === "rooms");
  const ended = () => (statsInside().games ?? []).some((row) => (row as { ending: string | null }).ending !== null);
  await waitFor("the room and the game to be written once everybody has left", async () => opened().length > 0 && ended(), 25_000).catch((error: Error) => problems.push(error.message));
  const inside = statsInside();
  check("the room is counted by its kind", JSON.stringify(opened()) === JSON.stringify([{ day: new Date().toISOString().slice(0, 10), what: "rooms", which: "public", count: 1 }]), inside);
  // Everyone here has one address and one browser, and the server restarted in between: that is one visitor.
  const visits = await ask("visits?days=7", ADMIN_KEY);
  const seen = (await visits.json()) as VisitsAnswer;
  check("one visitor, however often they came back, and that they finished a game", visits.status === 200 && JSON.stringify([seen.days.map((day) => day.visits), seen.now.country, seen.now.via, seen.now.way]) === JSON.stringify([[1], { LK: 1 }, { website: 1 }, { "phone/3": 1 }]), seen);
  const removed = await change(`links?code=${other.code}`, "DELETE");
  const byLink = (await (await ask("links?days=7", ADMIN_KEY)).json()) as LinksAnswer;
  check("that visitor counts for the link they came by last, with the game they finished, and a removed link is gone", removed.status === 200 && JSON.stringify(byLink.links.map(({ code: one, steps }) => [one, steps])) === JSON.stringify([["fb-a-01", [0, 0, 0, 1, 0]]]), byLink);
  const returned = (await (await ask("returning?days=7", ADMIN_KEY)).json()) as ReturningAnswer;
  check("the one who agreed is counted as new, by a hash of the number", returned.active === 1 && returned.all.players === 1 && returned.weeks.length === 1 && returned.played === 1 && !JSON.stringify(inside).includes(anasNumber), [returned, players()]);
  const games = await ask("games?days=7&offset=330", ADMIN_KEY);
  const recorded = (await games.json()) as GamesAnswer;
  check("the game that Ben left has one record, with its winner", games.status === 200 && JSON.stringify([recorded.now.games, recorded.now.running, recorded.now.won, recorded.now.people, recorded.latest.length]) === "[1,0,1,2,1]", recorded);
  check("which is not shown without the key", (await ask("games?days=7")).status === 401 && (await ask("countries?days=7")).status === 401);
  const played = (await (await ask("countries?days=7", ADMIN_KEY)).json()) as CountriesAnswer;
  check("with its players' country", JSON.stringify(played.now) === JSON.stringify({ players: { LK: 2 }, games: { LK: 1 } }), played);
  const board = await ask("board?days=366", ADMIN_KEY);
  const sums = (await board.json()) as BoardAnswer;
  check("the board's sums come from Cloudflare's own database", board.status === 200 && sums.tiles.length === 40 && sums.dice.length === 11 && sums.games === 1, sums);
  const held = (await (await ask("server?days=7", ADMIN_KEY)).json()) as ServerAnswer;
  check("the server's day: two people at once, and the game of this version", held.now.people === 2 && held.now.saved > 0 && JSON.stringify(held.versions.map((one) => [one.version, one.games, one.won])) === JSON.stringify([[version, 1, 1]]), held);
  const { saved, counted, maxRooms } = (await (await askLive(ADMIN_KEY)).json()) as LiveAnswer;
  check("and its limits, with what is used of them today", saved.most === 80_000 && saved.now > 0 && counted.most === 10_000 && counted.now > 0 && maxRooms === 100, { saved, counted, maxRooms });
  check("a period that is none is refused", (await ask("visits?days=0", ADMIN_KEY)).status === 400);
  check("and nothing about players is in the database: no name, code or address", !/Ana|Ben|"Cy|127\.0\.0\.1|::1/.test(JSON.stringify(inside)) && !JSON.stringify(inside).includes(code), inside);

  console.log("Starting it without its key…");
  stop(game);
  game = await startGame(root, scratch, PORT, { ...vars, MOVE_KEY: "", ADMIN_KEY: "too-short" });
  const keyless = await fetch(`${site}/health`);
  check("/health says that it isn't well, and nothing more", keyless.status === 503 && JSON.stringify(await keyless.json()) === JSON.stringify({ ok: false, version }), keyless.status);
  const noAdmin = await askLive("too-short");
  check("a short admin key opens nothing: there is no admin page then", noAdmin.status === 404, noAdmin.status);
  const refused = await upgradeFrom(site);
  check("nobody can play on it", refused >= 500, refused);
  check("the page is still there, for a game on one screen", (await fetch(site, { headers: AS_A_BROWSER })).status === 200);
}

try {
  await main();
} catch (error) {
  problems.push(`The check could not run: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  for (const connection of connections) connection.disconnect();
  stopAll();
  discord.close();
  rmSync(scratch, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.log(`\nProblems (${problems.length}):`);
  for (const message of problems) console.log(`  ✗ ${message}`);
  console.log("\nWorker check: FAILED");
  process.exit(1);
}
console.log("\nWorker check: all passed");
