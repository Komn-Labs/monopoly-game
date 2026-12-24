/**
 * The game on Cloudflare (SPEC.md Part 2, D): the only file that knows it.
 *
 * One Worker answers the game's address. The page's files are sent without
 * running it (wrangler.jsonc); it gives the page for an address that isn't a
 * file (a room link), answers `/health`, and passes `/socket`, the
 * live connections, to one Durable Object: a single small server that holds
 * every room in memory, as a Node server would.
 */
import type { DurableObjectNamespace, Fetcher, WebSocket, WebSocketPair as WebSocketPairType } from "@cloudflare/workers-types";
import { DEV_VERSION, SOCKET_PATH } from "@game/shared";
import { handleConnections } from "./connections.js";
import { Hub } from "./hub.js";
import { RoomStore } from "./rooms.js";
import { Signer } from "./signing.js";

declare const WebSocketPair: typeof WebSocketPairType;

interface Env {
  /** The page's files. */
  ASSETS: Fetcher;
  GAME_SERVER: DurableObjectNamespace;
  /** Signs moves and seat tokens (signing.ts): a secret, the same for good. Unset only in development. */
  MOVE_KEY?: string;
}

// A built server has its game version (tsup.config.ts); `npm run dev` has none.
declare const __GAME_VERSION__: string | undefined;
const version = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Says that the server is up, and which game version it runs.
    if (url.pathname === "/health") return Response.json({ ok: true, version });
    if (url.pathname !== SOCKET_PATH) return notAFile(request, url, env);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    if (!fromThisSite(request, url)) return new Response("Another site's page can't connect", { status: 403 });
    // Everyone reaches the same object. It is made in or near Western Europe, as the Render server was, and stays there.
    const server = env.GAME_SERVER.get(env.GAME_SERVER.idFromName("games"), { locationHint: "weur" });
    return (await server.fetch(request as never)) as unknown as Response;
  },
};

/**
 * An address no file has. A room link gets the page. A missing built file (an
 * open page can ask for one from before a deployment) must not: the browser
 * would keep the page as that picture or script.
 */
async function notAFile(request: Request, url: URL, env: Env): Promise<Response> {
  if (url.pathname.startsWith("/assets/")) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return (await env.ASSETS.fetch(new Request(new URL("/", url), request) as never)) as unknown as Response;
}

/** Another website's page must not use this server. A program can say anything here, so this protects nothing else. */
function fromThisSite(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (origin === null) return true;
  if (!URL.canParse(origin)) return false;
  const { host, hostname } = new URL(origin);
  // In development the page comes from Vite, on another port of the same computer.
  return host === url.host || (version === DEV_VERSION && (hostname === "localhost" || hostname === "127.0.0.1"));
}

/**
 * The game server. Its memory lasts while anyone is connected (the heartbeat
 * keeps it awake) and is gone after a deployment or a quiet spell: players
 * then bring their games back from their own copies (ROADMAP 6.5).
 */
export class GameServerObject {
  private readonly hub = new Hub();

  constructor(_state: unknown, env: Env) {
    const key = env.MOVE_KEY;
    if (!key) console.warn("MOVE_KEY is not set: after a restart, copies of a game are trusted as they are. Set it in production.");
    else if (key.length < 16) throw new Error("MOVE_KEY must be at least 16 characters");
    handleConnections(this.hub, new RoomStore({ signer: key ? new Signer(key) : undefined }), { version });
  }

  async fetch(request: Request): Promise<Response> {
    const [page, line] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    // Not `acceptWebSocket`: that lets the object sleep between messages, which would clear its rooms.
    line.accept();
    const socket = this.hub.open(line, new URL(request.url).searchParams.get("version"));
    line.addEventListener("message", ({ data }) => socket.receive(data));
    line.addEventListener("close", () => socket.ended());
    line.addEventListener("error", () => socket.ended());
    return new Response(null, { status: 101, webSocket: page } as ResponseInit);
  }
}
