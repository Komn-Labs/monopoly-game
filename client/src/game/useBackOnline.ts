/**
 * True for a few seconds after the internet comes back (the server wait leaves
 * "offline"), to confirm it: a note that just vanishes can go unnoticed. The
 * steps are `nextBackOnline` (problems.ts), tested without a page.
 */
import { useEffect, useState } from "react";
import { BACK_ONLINE_MS, nextBackOnline, type BackOnline, type ServerWait } from "./problems.js";

export function useBackOnline(server: ServerWait): boolean {
  const [state, setState] = useState<BackOnline>({ wasOffline: server === "offline", shown: false });
  const next = nextBackOnline(state, server);
  if (next !== state) setState(next);
  useEffect(() => {
    if (!state.shown) return;
    const timer = setTimeout(() => setState((now) => ({ ...now, shown: false })), BACK_ONLINE_MS);
    return () => clearTimeout(timer);
  }, [state.shown]);
  return state.shown;
}
