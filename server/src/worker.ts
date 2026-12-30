/**
 * The game on Cloudflare (SPEC.md Part 2, D): the only file that knows it.
 *
 * One Worker answers the game's address. The page's files are sent without
 * running it (wrangler.jsonc); it gives the page for an address that isn't a
 * file (a room link), answers `/health`, asks for the admin key on
 * `/admin/api/` (admin.ts), and passes `/socket`, the
 * live connections, to one Durable Object: a single small server that holds
 * every room in memory, as a Node server would.
 */
import type { D1Database, DurableObjectNamespace, DurableObjectState, Fetcher, HTMLRewriter as HTMLRewriterType, SqlStorage, WebSocket, WebSocketPair as WebSocketPairType } from "@cloudflare/workers-types";
import { DEV_VERSION, SOCKET_PATH } from "@game/shared";
import { ADMIN_API, adminAnswer, adminKeyProblem, adminRefusal } from "./admin.js";
import { handleConnections } from "./connections.js";
import { Countries } from "./countries.js";
import { Hub } from "./hub.js";
import { webPush } from "./push.js";
import { cloudflareRelay } from "./relay.js";
import { discordReports } from "./reports.js";
import { RoomStore } from "./rooms.js";
import { SavedRooms, type Storage } from "./saving.js";
import { keyProblem, signerFor } from "./signing.js";
import { HISTORY_PATHS, history } from "./stats/history.js";
import { changeLinks } from "./stats/links.js";
import { Stats, type StatsDatabase } from "./stats/stats.js";

declare const WebSocketPair: typeof WebSocketPairType;
declare const HTMLRewriter: typeof HTMLRewriterType;

interface Env {
  /** The page's files. */
  ASSETS: Fetcher;
  GAME_SERVER: DurableObjectNamespace;
  /** Signs moves and seat tokens (signing.ts): a secret, the same for good. Only `npm run dev` runs without it; a deploy without it fails (wrangler.jsonc). */
  MOVE_KEY?: string;
  /** Opens the admin page (admin.ts, docs/ADMIN.md): a secret. Without it there is no admin page, and the game runs as always. */
  ADMIN_KEY?: string;
  /** The database for the admin page's numbers (stats/stats.ts), D1. Without it nothing is counted. */
  STATS?: D1Database;
  /** The relay for live chat (relay.ts), a TURN key of Cloudflare Realtime: its ID, and its secret. Without them live chat works only in private rooms, for browsers that can connect directly. */
  TURN_KEY_ID?: string;
  TURN_KEY_SECRET?: string;
  /** Where players' reports go (reports.ts): the address of a Discord webhook, a secret, as anyone who has it can write there. Without it reports can't be sent. */
  REPORT_WEBHOOK_URL?: string;
  /** For notifications (push.ts): the game's key pair, made once with `npm run push:keys`. The private one is a secret. New ones cost every player their notifications until they next open the game. Without them the page offers none. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

/** Where a push service writes if our notifications cause trouble (the same as in the privacy policy). */
const CONTACT = "mailto:support@komnlabs.com";

// A built server has its game version (tsup.config.ts); `npm run dev` has none.
declare const __GAME_VERSION__: string | undefined;
const version = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

/** For the Worker's own answers, which are never a page. The page and its files have theirs in client/public/_headers. */
const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

/** How the Worker tells the game server a player's internet address, for its limits (addresses.ts). */
const ADDRESS_HEADER = "X-Player-Address";
/** And their country, for the admin page (countries.ts). */
const COUNTRY_HEADER = "X-Player-Country";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Says that the server is up, and which game version it runs. Without its key the game server doesn't start: the log says why.
    if (url.pathname === "/health") {
      const problem = keyProblem(env.MOVE_KEY, version);
      if (problem) console.error(problem);
      return Response.json({ ok: !problem, version }, { status: problem ? 503 : 200, headers: HEADERS });
    }
    if (url.pathname.startsWith(ADMIN_API)) return admin(request, url, env);
    if (url.pathname !== SOCKET_PATH) return notAFile(request, url, env);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426, headers: HEADERS });
    if (!fromThisSite(request, url)) return new Response("Another site's page can't connect", { status: 403, headers: HEADERS });
    // Cloudflare writes CF-Connecting-IP, and refuses a visitor who sends one; `set` replaces what they wrote here.
    const onward = new Request(request);
    onward.headers.set(ADDRESS_HEADER, request.headers.get("CF-Connecting-IP") ?? "");
    onward.headers.set(COUNTRY_HEADER, request.headers.get("CF-IPCountry") ?? "");
    return (await gameServer(env).fetch(onward as never)) as unknown as Response;
  },
};

/** Everyone reaches the same object. It is made in or near Western Europe, as the Render server was, and stays there. */
const gameServer = (env: Env) => env.GAME_SERVER.get(env.GAME_SERVER.idFromName("games"), { locationHint: "weur" });

/** What the admin page asks for. A wrong key stops here, so guessing one never reaches the games. */
async function admin(request: Request, url: URL, env: Env): Promise<Response> {
  const headers = { ...HEADERS, "Cache-Control": "no-store" };
  const problem = adminKeyProblem(env.ADMIN_KEY);
  if (problem) console.warn(problem);
  const refusal = adminRefusal(env.ADMIN_KEY, request.method, url.pathname, request.headers.get("Authorization"));
  if (refusal) return new Response(refusal.text, { status: refusal.status, headers });
  if (HISTORY_PATHS.includes(url.pathname)) {
    const database = env.STATS && statsDatabase(env.STATS);
    const { status, body } =
      request.method === "GET"
        ? await history(database, url.pathname, url.searchParams, Date.now())
        : await changeLinks(database, request.method, url.searchParams.get("code"), () => request.text(), Date.now());
    return Response.json(body, { status, headers });
  }
  // A new request: the key goes no further.
  const { status, body } = (await gameServer(env).fetch(url.href)) as unknown as Response;
  return new Response(body, { status, headers: { ...headers, "Content-Type": "application/json" } });
}

/** A room link, as the page reads it (client/src/route.ts). */
const ROOM = /^\/room\/([A-Za-z]{4,8})\/?$/;

/**
 * An address no file has. It gets the page, and a room link the same page with
 * an invitation for WhatsApp and the like to show (`room.html`,
 * client/src/linkPreview/). A missing built file (an
 * open page can ask for one from before a deployment) must not: the browser
 * would keep the page as that picture or script.
 */
async function notAFile(request: Request, url: URL, env: Env): Promise<Response> {
  if (url.pathname.startsWith("/assets/")) return new Response("Not found", { status: 404, headers: { ...HEADERS, "Cache-Control": "no-store" } });
  const code = ROOM.exec(url.pathname)?.[1]?.toUpperCase();
  const page = await env.ASSETS.fetch(new Request(new URL(code ? "/room" : "/", url), request) as never);
  if (!code) return page as unknown as Response;
  // The preview's own address: with the home page's, Facebook would show the home page for the room.
  const own = new HTMLRewriter().on('meta[property="og:url"]', { element: (tag) => void tag.setAttribute("content", `${url.origin}/room/${code}`) });
  return own.transform(page) as unknown as Response;
}

/** The pages packed inside our apps (docs/ANDROID.md): their files are on the phone, at these addresses. */
const APP_ORIGINS: readonly string[] = ["https://localhost", "capacitor://localhost"]; // Android, iPhone

/** Another website's page must not use this server. A program can say anything here, so this protects nothing else. */
function fromThisSite(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (origin === null || APP_ORIGINS.includes(origin)) return true;
  if (!URL.canParse(origin)) return false;
  const { host, hostname } = new URL(origin);
  // In development the page comes from Vite, on another port of the same computer.
  return host === url.host || (version === DEV_VERSION && (hostname === "localhost" || hostname === "127.0.0.1"));
}

/**
 * The object's own storage. What is written goes out before any message sent
 * after it, as Cloudflare holds messages back until the writing is done.
 */
function sqlStorage(sql: SqlStorage): Storage {
  let ready = false;
  const run = (query: string, ...values: string[]) => {
    // Not in the constructor: if this fails, the game must still start (saving.ts).
    if (!ready) sql.exec("CREATE TABLE IF NOT EXISTS saved (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID");
    ready = true;
    return sql.exec<{ key: string; value: string }>(query, ...values);
  };
  return {
    put: (key, value) => run("INSERT INTO saved VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value).rowsWritten,
    delete: (key) => run("DELETE FROM saved WHERE key = ?", key).rowsWritten,
    *all() {
      for (const { key, value } of run("SELECT key, value FROM saved ORDER BY key")) yield [key, value] as const;
    },
  };
}

/** Cloudflare's D1. A batch is one transaction. */
function statsDatabase(d1: D1Database): StatsDatabase {
  return {
    async write(statements) {
      const results = await d1.batch(statements.map(([sql, ...values]) => d1.prepare(sql).bind(...values)));
      return results.reduce((rows, { meta }) => rows + meta.rows_written, 0);
    },
    read: async (sql, ...values) => (await d1.prepare(sql).bind(...values).all<Record<string, string | number | null>>()).results,
  };
}

/**
 * The game server. Its memory lasts while anyone is connected (the heartbeat
 * keeps it awake) and is gone after a deployment or a quiet spell: the rooms
 * are saved in its storage, and opened again when it next starts.
 */
export class GameServerObject {
  private readonly hub = new Hub();
  private readonly store: RoomStore;
  private readonly stats: Stats | undefined;
  private readonly countries = new Countries();

  constructor(state: DurableObjectState, env: Env) {
    const signer = signerFor(env.MOVE_KEY, version);
    if (!signer) console.warn("MOVE_KEY is not set: after a restart, copies of a game are trusted as they are. Only for development.");
    const relay = env.TURN_KEY_ID && env.TURN_KEY_SECRET ? cloudflareRelay(env.TURN_KEY_ID, env.TURN_KEY_SECRET) : undefined;
    const sendReport = env.REPORT_WEBHOOK_URL ? discordReports(env.REPORT_WEBHOOK_URL) : undefined;
    if (!sendReport) console.warn("REPORT_WEBHOOK_URL is not set: players' reports can't be sent. Set it in production.");
    const push = env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? webPush(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, CONTACT) : undefined;
    this.store = new RoomStore({ signer, saved: new SavedRooms(sqlStorage(state.storage.sql)) });
    this.stats = env.STATS && new Stats(statsDatabase(env.STATS), version);
    handleConnections(this.hub, this.store, { version, relay, sendReport, push, stats: this.stats, countries: this.countries });
  }

  async fetch(request: Request): Promise<Response> {
    // Only the Worker can ask this, and it has checked the key.
    const { pathname } = new URL(request.url);
    if (pathname.startsWith(ADMIN_API)) return Response.json(adminAnswer(pathname, this.store, this.countries, this.hub.size, this.stats));
    const [page, line] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    // Not `acceptWebSocket`: that lets the object sleep between messages, which would clear its rooms.
    line.accept();
    const { headers } = request;
    const asked = new URL(request.url).searchParams;
    const socket = this.hub.open(line, asked.get("version"), {
      address: headers.get(ADDRESS_HEADER),
      country: headers.get(COUNTRY_HEADER),
      agent: headers.get("User-Agent"),
      origin: headers.get("Origin"),
      device: asked.get("device"),
      page: asked.get("page"),
      link: asked.get("ref"),
      crashed: asked.get("crashed"),
    });
    line.addEventListener("message", ({ data }) => socket.receive(data));
    line.addEventListener("close", () => socket.ended());
    line.addEventListener("error", () => socket.ended());
    return new Response(null, { status: 101, webSocket: page } as ResponseInit);
  }
}
