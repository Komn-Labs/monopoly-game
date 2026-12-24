/**
 * Cloudflare's relay (Realtime TURN) for live chat: it carries the voices of
 * browsers that can't connect directly, and of everyone in a public room, so
 * strangers don't see each other's internet address. This gets the short-lived
 * name and password a browser needs for it. worker.ts gives it the key; the
 * rest of the server only knows a function that may give a list.
 * https://developers.cloudflare.com/realtime/turn/generate-credentials/
 */
import type { IceServer } from "@game/shared";

/** The relay's servers with a name and password, or null when there is no relay now. Never rejects. */
export type Relay = () => Promise<IceServer[] | null>;

/** How long a name and password work: longer than any game. */
const LASTS_S = 12 * 60 * 60;
/** One is given to everyone who joins for this long: few requests, and each still lasts for hours. */
export const REUSED_MS = 60 * 60_000;
const GIVE_UP_MS = 4_000;

const isServer = (value: unknown): value is IceServer =>
  typeof value === "object" && value !== null && Array.isArray((value as IceServer).urls) && (value as IceServer).urls.every((url) => typeof url === "string");

export function cloudflareRelay(keyId: string, secret: string, ask: typeof fetch = (...request) => fetch(...request)): Relay {
  let kept: { servers: IceServer[]; at: number } | null = null;
  return async () => {
    if (kept && Date.now() - kept.at < REUSED_MS) return kept.servers;
    try {
      const answer = await ask(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: LASTS_S }),
        signal: AbortSignal.timeout(GIVE_UP_MS),
      });
      if (!answer.ok) throw new Error(`status ${answer.status}`);
      const servers = ((await answer.json()) as { iceServers?: unknown }).iceServers;
      // Without a password there is no relay in it.
      if (!Array.isArray(servers) || !servers.every(isServer) || !servers.some((server) => server.credential)) throw new Error("no relay in the answer");
      kept = { servers, at: Date.now() };
      return servers;
    } catch (error) {
      console.error("Couldn't get the relay for live chat:", error);
      return null;
    }
  };
}
