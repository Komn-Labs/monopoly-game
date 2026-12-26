import { useSyncExternalStore } from "react";
import type { ThemeId } from "@game/shared";

/**
 * When the game screen takes its phone layout (8.4): a phone held upright (narrow, and narrower than
 * it is tall), or held sideways (too short for the panels beside the board). A tablet is neither (13.6): held upright
 * it is 744 px wide or more and gets the tall computer layout (themes/city/tablet.css), and a tablet
 * sideways stays wider than any phone, so its keyboard, which makes the page short, doesn't turn it into a phone.
 * The styles key on the class `game--phone`, which only this sets.
 */
export const PHONE_LAYOUT = "(max-width: 700px) and (max-aspect-ratio: 9/10), (max-width: 1000px) and (max-height: 540px)";
/** The main pointer is a finger: a phone or a tablet, whichever layout it gets. */
export const TOUCH_SCREEN = "(pointer: coarse)";

const listen = (media: string) => (changed: () => void): (() => void) => {
  const query = typeof window === "undefined" ? undefined : window.matchMedia?.(media);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
};
const subscribe = listen(PHONE_LAYOUT);
const subscribeTouch = listen(TOUCH_SCREEN);

export const touchNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(TOUCH_SCREEN).matches ?? false);

/** Whether the player uses a finger: the dice are tapped, no key is named, and tips open on a tap (13.6). */
export const useTouchScreen = (): boolean => useSyncExternalStore(subscribeTouch, touchNow, touchNow);

export const phoneNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(PHONE_LAYOUT).matches ?? false);

/** Whether the screen should use the phone layout now; it changes as the phone is turned. */
export function usePhoneLayout(): boolean {
  // The screen is only ever drawn in a browser; tests draw it on the "server" with a stand-in window.
  return useSyncExternalStore(subscribe, phoneNow, phoneNow);
}

/**
 * The setup page has one roomy layout for fingers (13.3), and the form in the board's middle for a computer: the
 * players' rows don't fit there on a window taller than wide, or with coins large enough for a finger.
 */
const SETUP_ROOMY = `${PHONE_LAYOUT}, (max-aspect-ratio: 9/10), ${TOUCH_SCREEN}`;
const subscribeSetup = listen(SETUP_ROOMY);
const setupNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(SETUP_ROOMY).matches ?? false);
export const useRoomySetup = (): boolean => useSyncExternalStore(subscribeSetup, setupNow, setupNow);

/** The waiting room in one column (a phone's): on any page taller than wide, where its columns don't fit beside each other. */
const ROOM_UPRIGHT = `${PHONE_LAYOUT}, (max-aspect-ratio: 9/10)`;
const subscribeRoom = listen(ROOM_UPRIGHT);
const roomNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(ROOM_UPRIGHT).matches ?? false);
export const useUprightRoom = (): boolean => useSyncExternalStore(subscribeRoom, roomNow, roomNow);

/** The theme a game is drawn in on this screen: a phone always shows Model city, the one drawn for phones (8.4). No rule reads it. */
export function useScreenTheme(chosen: ThemeId): ThemeId {
  return usePhoneLayout() ? "city" : chosen;
}
