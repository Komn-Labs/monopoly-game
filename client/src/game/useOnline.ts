/**
 * Whether the device says it is online (`navigator.onLine`), updated as the
 * browser reports it. Only a "no" means something: "yes" only says a network
 * is attached, not that the internet is reachable. So the page uses it to say
 * "you're offline" at once, and never to skip trying the server.
 */
import { useSyncExternalStore } from "react";

export function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export const onlineNow = (): boolean => navigator.onLine;

export function useOnline(): boolean {
  // Rendered without a browser (tests, server rendering), the device is taken to be online.
  return useSyncExternalStore(subscribeOnline, onlineNow, () => true);
}
