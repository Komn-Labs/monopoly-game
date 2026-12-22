import { useSyncExternalStore } from "react";
import type { ThemeId } from "@game/shared";

/**
 * When the game screen takes its phone layout (8.4): a window held upright
 * (narrower than it is tall, so a board beside the panels would be tiny), or
 * one too short for the panels beside the board (a phone held sideways).
 * The styles key on the class `game--phone`, which only this sets.
 */
export const PHONE_LAYOUT = "(max-aspect-ratio: 9/10), (max-height: 540px)";

function subscribe(changed: () => void): () => void {
  const query = typeof window === "undefined" ? undefined : window.matchMedia?.(PHONE_LAYOUT);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

export const phoneNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(PHONE_LAYOUT).matches ?? false);

/** Whether the screen should use the phone layout now; it changes as the phone is turned. */
export function usePhoneLayout(): boolean {
  // The screen is only ever drawn in a browser; tests draw it on the "server" with a stand-in window.
  return useSyncExternalStore(subscribe, phoneNow, phoneNow);
}

/** The theme a game is drawn in on this screen: a phone always shows Model city, the one drawn for phones (8.4). No rule reads it. */
export function useScreenTheme(chosen: ThemeId): ThemeId {
  return usePhoneLayout() ? "city" : chosen;
}
