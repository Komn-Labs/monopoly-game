/**
 * Asks the server for the rooms that are open now (server/src/admin.ts) and
 * for the sums of a period (server/src/stats/history.ts), with the admin key. The key is kept only as long as the tab is open.
 */
import { useEffect, useState } from "react";
import type { AdminPath, HistoryPath, LiveAnswer, OneRoomAnswer } from "../../../server/src/adminApi.js";

const LIVE: AdminPath = "/admin/api/live";
export const LIVE_REFRESH_MS = 5000;
/** The numbers of the days are asked for again this often. */
export const HISTORY_REFRESH_MS = 5 * 60_000;
/** An answer that takes longer than this doesn't come. */
const LONGEST_WAIT_MS = 10_000;

export const ADMIN_KEY_KEPT = "boardGame.adminKey";

/** `not-set-up`: the server has no good `ADMIN_KEY`, so it says that there is no admin page. `no-stats`: its stats database is missing or doesn't answer. */
export type Refusal = "wrong-key" | "not-set-up" | "unreachable" | "no-stats";
export type Asked<Answer> = { ok: true; answer: Answer } | { ok: false; why: Refusal };

export async function ask<Answer>(key: string, path: string, get: typeof fetch = fetch): Promise<Asked<Answer>> {
  // The browser refuses to send any other character, and no key has one.
  if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, why: "wrong-key" };
  try {
    const response = await get(path, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(LONGEST_WAIT_MS) });
    if (response.ok) return { ok: true, answer: (await response.json()) as Answer };
    if (response.status === 401) return { ok: false, why: "wrong-key" };
    if (response.status === 404) return { ok: false, why: "not-set-up" };
    // The server says so in JSON; without that the answer comes from something on the way.
    if (response.status === 503 && typeof ((await response.json()) as { problem?: unknown }).problem === "string") return { ok: false, why: "no-stats" };
  } catch {
    // No connection, or an answer that isn't one.
  }
  return { ok: false, why: "unreachable" };
}

export const askLive = (key: string, get?: typeof fetch): Promise<Asked<LiveAnswer>> => ask(key, LIVE, get);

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

/** Whether asking again with the same key is no use. */
const isRefusal = (why: Refusal): boolean => why === "wrong-key" || why === "not-set-up";

export interface Now<Answer> {
  /** The latest answer; null until the first. It stays while the server can't be reached. */
  answer: Answer | null;
  /** When it came, by this browser's clock. */
  at: number;
  /** Whether the last request failed. */
  lost: boolean;
}

/** How something is now, asked for every `everyMs`. `path`: null: nothing is asked. `onRefused`: the key isn't taken any more. */
function useNow<Answer>(key: string, path: string | null, everyMs: number, onRefused: (why: Refusal) => void): Now<Answer> {
  const [state, setState] = useState<Now<Answer> & { path: string | null }>({ path, ...NOTHING_YET });
  useEffect(() => {
    if (path === null) return;
    let current = true;
    const stop = repeatWhileShown(async () => {
      const asked = await ask<Answer>(key, path);
      if (!current) return;
      if (asked.ok) setState({ path, answer: asked.answer, at: Date.now(), lost: false });
      else if (!isRefusal(asked.why)) setState((old) => ({ ...(old.path === path ? old : { path, ...NOTHING_YET }), lost: true }));
      else onRefused(asked.why);
    }, everyMs);
    return () => {
      current = false;
      stop();
    };
  }, [key, path, everyMs, onRefused]);
  // Of another room: not this one's.
  return state.path === path ? state : NOTHING_YET;
}
const NOTHING_YET = { answer: null, at: 0, lost: false };

/** The open rooms. */
export const useLive = (key: string, everyMs: number, onRefused: (why: Refusal) => void) => useNow<LiveAnswer>(key, LIVE, everyMs, onRefused);
/** One room and its game; `code` null: none is opened. */
export const useOneRoom = (key: string, code: string | null, onRefused: (why: Refusal) => void) => useNow<OneRoomAnswer>(key, code && `${LIVE}/${code}`, LIVE_REFRESH_MS, onRefused);

/** Changes something: the owner's links, and nothing else (server/src/stats/links.ts). `problem`: why not, in words. */
export async function change<Answer>({ key, onRefused }: Pick<Asker, "key" | "onRefused">, method: "POST" | "DELETE", path: string, sent?: object, get: typeof fetch = fetch): Promise<{ answer: Answer } | { problem: string }> {
  try {
    const response = await get(path, { method, headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(LONGEST_WAIT_MS), ...(sent && { body: JSON.stringify(sent) }) });
    if (response.status === 401) onRefused("wrong-key");
    const answer = (await response.json()) as Answer & { problem?: unknown };
    if (response.ok) return { answer };
    if (typeof answer.problem === "string") return { problem: answer.problem };
  } catch {
    // No connection, or an answer that isn't one.
  }
  return { problem: "The server can’t be reached, so this page doesn’t know whether that worked. Look at the list." };
}

/** Who asks: the key, what to do when it isn't taken any more, and the answers so far, so that going back to a page shows it at once. */
export interface Asker {
  key: string;
  onRefused: (why: Refusal) => void;
  kept: Map<string, unknown>;
}

export interface History<Answer> {
  /** Null until the first answer for these days. It stays while the server can't be reached. */
  answer: Answer | null;
  /** Why the last request failed; null: it didn't. */
  problem: Refusal | null;
}

/** The sums of a period (`/admin/api/visits?days=30`), asked for now and every few minutes while the page is on the screen. `again`: another number asks at once. */
export function useHistory<Answer>({ key, onRefused, kept }: Asker, path: HistoryPath, days: number, more = "", again = 0): History<Answer> {
  const address = `${path}?days=${days}${more}`;
  const [failed, setFailed] = useState<{ address: string; why: Refusal | null }>({ address, why: null });
  const [, setCame] = useState(0);
  useEffect(() => {
    let current = true;
    const stop = repeatWhileShown(async () => {
      const asked = await ask<Answer>(key, address);
      if (!current) return;
      if (asked.ok) kept.set(address, asked.answer);
      else if (isRefusal(asked.why)) return onRefused(asked.why);
      setFailed({ address, why: asked.ok ? null : asked.why });
      setCame((times) => times + 1);
    }, HISTORY_REFRESH_MS);
    return () => {
      current = false;
      stop();
    };
  }, [key, address, onRefused, kept, again]);
  return { answer: (kept.get(address) as Answer | undefined) ?? null, problem: failed.address === address ? failed.why : null };
}
