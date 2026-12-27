/**
 * Does something every so often, only while the page is seen: for what a player looks at (a countdown, a progress bar),
 * which on a hidden page only wakes the phone (13.7). Shown again, it is done at once, so nothing old is seen.
 * Not for what must go on while the page is hidden (the connection, the live chat). Returns how to stop.
 */
export function whileSeen(ms: number, act: () => void): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const set = (): void => {
    clearInterval(timer);
    timer = document.hidden ? undefined : setInterval(act, ms);
  };
  const changed = (): void => {
    if (!document.hidden) act();
    set();
  };
  set();
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}
