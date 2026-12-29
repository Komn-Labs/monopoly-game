import { useSyncExternalStore } from "react";
import type { ThemeId } from "@game/shared";
import { SteadyLayout } from "./steadyLayout.js";

/**
 * When the game screen takes its phone layout (8.4): a phone held upright (narrow, and narrower than
 * it is tall), or held sideways (too short for the panels beside the board); also a computer's window as short as that.
 * A tablet is neither (13.6), unless it is as small as a phone (up to 700 px wide): it gets the computer layout, upright
 * with the board on top (themes/tablet.css). A keyboard on the screen changes nothing (`SteadyLayout`).
 * The styles key on the class `game--phone`, which only this sets.
 */
export const PHONE_LAYOUT =
  "(max-width: 700px) and (max-aspect-ratio: 9/10), (max-width: 1000px) and (max-height: 540px), (pointer: fine) and (max-height: 540px)";
/** The main pointer is a finger: a phone or a tablet, whichever layout it gets. */
export const TOUCH_SCREEN = "(pointer: coarse)";
/**
 * Taller than wide, or nearly square and too narrow for panels beside the board: they go under it. The same words are in
 * themes/tablet.css, which draws it.
 */
export const STACKED = "(max-aspect-ratio: 9/10), (max-width: 1100px) and (max-aspect-ratio: 5/4)";

const matches = (media: string) => (): boolean => typeof window !== "undefined" && (window.matchMedia?.(media).matches ?? false);

const listen = (media: string) => (changed: () => void): (() => void) => {
  const query = typeof window === "undefined" ? undefined : window.matchMedia?.(media);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
};

/** A box whose keyboard is on the screen: not a checkbox or a button. */
export const typing = (): boolean => {
  const at = document.activeElement;
  return at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit"].includes(at.type));
};

/** Whether the page has this layout, kept while the player types. `except`: not where the page has this other one. */
function steady(media: string, except?: string) {
  const [has, hasOther] = [matches(media), except === undefined ? () => false : matches(except)];
  const layout = new SteadyLayout({ matches: () => has() && !hasOther(), width: () => window.innerWidth, typing });
  const subscribe = (changed: () => void): (() => void) => {
    const leave = layout.subscribe(changed);
    const forget = listen(except === undefined ? media : `${media}, ${except}`)(layout.resized);
    window.addEventListener("resize", layout.resized);
    return () => {
      window.removeEventListener("resize", layout.resized);
      forget();
      leave();
    };
  };
  return { subscribe, now: layout.now };
}

const phone = steady(PHONE_LAYOUT);
export const phoneNow = phone.now;

/** Whether the screen should use the phone layout now; it changes as the phone is turned. */
export function usePhoneLayout(): boolean {
  // The screen is only ever drawn in a browser; tests draw it on the "server" with a stand-in window.
  return useSyncExternalStore(phone.subscribe, phoneNow, phoneNow);
}

const subscribeTouch = listen(TOUCH_SCREEN);
export const touchNow = matches(TOUCH_SCREEN);

/** Whether the player uses a finger: the dice are tapped, no key is named, and tips open on a tap (13.6). */
export const useTouchScreen = (): boolean => useSyncExternalStore(subscribeTouch, touchNow, touchNow);

/**
 * An online game whose page is too narrow for the chat, the board and the panels beside each other: the chat is a button
 * that opens it as a sheet, as in the waiting room. Not where the panels are under the board: the chat stands beside them there.
 */
export const CHAT_FOLDED = "(max-width: 1260px)";
const folded = steady(CHAT_FOLDED, STACKED);
export const useFoldedChat = (): boolean => useSyncExternalStore(folded.subscribe, folded.now, folded.now);

/**
 * The setup page has one roomy layout for fingers (13.3), and the form in the board's middle for a computer: the
 * players' rows don't fit there on a window taller than wide, or with coins large enough for a finger.
 */
const setup = steady(`${PHONE_LAYOUT}, ${STACKED}, ${TOUCH_SCREEN}`);
export const useRoomySetup = (): boolean => useSyncExternalStore(setup.subscribe, setup.now, setup.now);

/** The waiting room in one column (a phone's): where its columns don't fit beside each other. */
const room = steady(`${PHONE_LAYOUT}, ${STACKED}`);
export const useUprightRoom = (): boolean => useSyncExternalStore(room.subscribe, room.now, room.now);

/**
 * The shape of the results page's graph (13.3), whose words shrink with it: drawn narrow and tall on a phone held upright
 * (the same words as "Upright" in screens/pages-phone.css), smaller on a small phone held sideways, so it is never taller than the screen.
 */
export type PageShape = "wide" | "upright" | "sideways";
const uprightPage = "(max-width: 479px), (max-width: 700px) and (max-aspect-ratio: 9/10)";
const smallPage = "(max-width: 700px)";
const [subscribeUpright, subscribeSmall] = [listen(uprightPage), listen(smallPage)];
const [uprightNow, smallNow] = [matches(uprightPage), matches(smallPage)];
const subscribeShape = (changed: () => void): (() => void) => {
  const leave = [subscribeUpright(changed), subscribeSmall(changed)];
  return () => leave.forEach((stop) => stop());
};
const shapeNow = (): PageShape => (uprightNow() ? "upright" : smallNow() ? "sideways" : "wide");
export const usePageShape = (): PageShape => useSyncExternalStore(subscribeShape, shapeNow, shapeNow);

/** The theme a game is drawn in on this screen: a phone always shows Model city, the one drawn for phones (8.4). No rule reads it. */
export function useScreenTheme(chosen: ThemeId): ThemeId {
  return usePhoneLayout() ? "city" : chosen;
}
/** The same, outside drawing. */
export const screenThemeNow = (chosen: ThemeId): ThemeId => (phoneNow() ? "city" : chosen);
