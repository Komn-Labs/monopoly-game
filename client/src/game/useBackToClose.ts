import { useEffect, useRef } from "react";
import { BackStack } from "./backStack.js";

let stack: BackStack | null = null;

/** The page's one stack of windows, made when the first window opens (there is no `window` before). */
function backStack(): BackStack {
  if (!stack) {
    stack = new BackStack(window.history);
    // Only the browser's own: `goTo` (route.ts) says "popstate" itself to tell the page its address changed.
    window.addEventListener("popstate", (event) => event.isTrusted && stack!.popped());
  }
  return stack;
}

/** The windows that are open, the top one last: the one opened last lies over the others. */
const windows: Array<() => void> = [];

/** Escape closes the top window, and only that one. Our apps send it too, for the phone's Back button (nativeApp/backButton.ts). */
function onKey(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const close = windows.at(-1);
  if (!close) return;
  event.preventDefault();
  close();
}

/**
 * While this window is open, the phone's Back button (or the browser's) closes it instead of leaving the
 * game, and so does Escape. Call it in every window and sheet that has a close of its own (13.2), and listen for
 * neither anywhere else: both close the top one, so a window under another needs nothing special. `enabled`
 * false: there is nothing to close now.
 */
export function useBackToClose(close: () => void, enabled = true): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  const entry = useRef<ReturnType<BackStack["enter"]> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const back = backStack();
    const shut = () => closeRef.current();
    windows.push(shut);
    if (windows.length === 1) window.addEventListener("keydown", onKey);
    entry.current = entry.current ? back.reenter(entry.current, shut) : back.enter(shut);
    return () => {
      windows.splice(windows.indexOf(shut), 1);
      if (windows.length === 0) window.removeEventListener("keydown", onKey);
      if (entry.current) back.leave(entry.current);
    };
  }, [enabled]);
}

/** Runs a change of the page's address once no closed window's entry is still on its way out of the history (route.ts). */
export function whenBackSettled(change: () => void): void {
  if (stack) stack.whenSettled(change);
  else change();
}
