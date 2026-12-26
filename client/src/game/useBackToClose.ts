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

/**
 * While this window is open, the phone's Back button (or the browser's) closes it instead of leaving the
 * game. Call it in every window and sheet that has a close of its own (13.2). Back closes the top one, so a
 * window under another needs nothing special. `enabled` false: there is nothing to close now.
 */
export function useBackToClose(close: () => void, enabled = true): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  const entry = useRef<ReturnType<BackStack["enter"]> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const back = backStack();
    const shut = () => closeRef.current();
    entry.current = entry.current ? back.reenter(entry.current, shut) : back.enter(shut);
    return () => {
      if (entry.current) back.leave(entry.current);
    };
  }, [enabled]);
}

/** Runs a change of the page's address once no closed window's entry is still on its way out of the history (route.ts). */
export function whenBackSettled(change: () => void): void {
  if (stack) stack.whenSettled(change);
  else change();
}
