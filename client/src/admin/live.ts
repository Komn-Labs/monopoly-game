/**
 * Asks the server for the rooms that are open now (server/src/admin.ts), with
 * the admin key. The key is kept only as long as the tab is open.
 */
import { useEffect, useState } from "react";
import type { AdminPath, LiveAnswer } from "../../../server/src/adminApi.js";

const LIVE: AdminPath = "/admin/api/live";
export const LIVE_REFRESH_MS = 5000;
/** An answer that takes longer than this doesn't come. */
const LONGEST_WAIT_MS = 10_000;

export const ADMIN_KEY_KEPT = "boardGame.adminKey";

/** `not-set-up`: the server has no good `ADMIN_KEY`, so it says that there is no admin page. */
export type Refusal = "wrong-key" | "not-set-up" | "unreachable";
export type Asked = { ok: true; live: LiveAnswer } | { ok: false; why: Refusal };

export async function askLive(key: string, get: typeof fetch = fetch): Promise<Asked> {
  // The browser refuses to send any other character, and no key has one.
  if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, why: "wrong-key" };
  try {
    const response = await get(LIVE, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(LONGEST_WAIT_MS) });
    if (response.ok) return { ok: true, live: (await response.json()) as LiveAnswer };
    if (response.status === 401) return { ok: false, why: "wrong-key" };
    if (response.status === 404) return { ok: false, why: "not-set-up" };
  } catch {
    // No connection, or an answer that isn't one.
  }
  return { ok: false, why: "unreachable" };
}

/**
 * Runs something now and again `everyMs` after it is done, but only while the
 * page is on the screen: each request wakes the game server, which has a daily
 * allowance (SPEC.md Part 2, D). Returns what stops it.
 */
export function repeatWhileShown(run: () => Promise<void>, everyMs: number, page: Pick<Document, "hidden" | "addEventListener" | "removeEventListener"> = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  const next = async () => {
    clearTimeout(timer);
    if (running || stopped || page.hidden) return;
    running = true;
    await run();
    running = false;
    if (!stopped && !page.hidden) timer = setTimeout(next, everyMs);
  };
  page.addEventListener("visibilitychange", next);
  void next();
  return () => {
    stopped = true;
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", next);
  };
}

export interface Live {
  /** The latest answer; null until the first. It stays while the server can't be reached. */
  live: LiveAnswer | null;
  /** When it came, by this browser's clock. */
  at: number;
  /** Whether the last request failed. */
  lost: boolean;
}

/** The open rooms, kept up to date. `onRefused`: the key isn't taken any more. */
export function useLive(key: string, onRefused: (why: Refusal) => void): Live {
  const [state, setState] = useState<Live>({ live: null, at: 0, lost: false });
  useEffect(() => {
    let current = true;
    const stop = repeatWhileShown(async () => {
      const asked = await askLive(key);
      if (!current) return;
      if (asked.ok) setState({ live: asked.live, at: Date.now(), lost: false });
      else if (asked.why === "unreachable") setState((old) => ({ ...old, lost: true }));
      else onRefused(asked.why);
    }, LIVE_REFRESH_MS);
    return () => {
      current = false;
      stop();
    };
  }, [key, onRefused]);
  return state;
}
