/**
 * Going back in the app: Android's Back button, and on an iPhone, which has none,
 * a swipe from the left edge of the screen, as in other apps. It never loses a game by accident:
 *   - an open window or sheet closes, as Escape does on a computer (a window
 *     that needs an answer, like Buy, stays), and so does a part of the home page;
 *   - in an online room or game the app goes behind the phone's home screen,
 *     and the seat is still there on return (an iPhone app can't do that by
 *     itself, so there nothing happens);
 *   - from any other page it goes to the home page (a game on one screen is
 *     saved, and "Play on one screen" goes on with it);
 *   - from the home page it leaves the app, as Back does in other apps (not on an iPhone).
 */
import { App, type EdgeGestureListenerEvent } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { HOME, parseRoute, type Route } from "../route.js";

export type BackStep = "close" | "leaveApp" | "home";

export function backStep(page: Route["page"], on: { window: boolean; online: boolean }): BackStep {
  if (on.window) return "close";
  if (page !== "local" && on.online) return "leaveApp";
  return page === "home" ? "leaveApp" : "home";
}

/** How much of the screen's width a swipe crosses to count; a shorter one was let go on purpose. */
export const SWIPE_ACROSS = 0.25;

/** Whether an iPhone's edge gesture means "back". The plugin says "commit" for every finger lifted, however short the swipe. */
export const isBackSwipe = ({ phase, swipeEdge, progress = 0 }: EdgeGestureListenerEvent): boolean =>
  phase === "commit" && swipeEdge === "left" && progress >= SWIPE_ACROSS;

const shown = (selector: string): boolean => document.querySelector(selector) !== null;

const onIphone = (): boolean => Capacitor.getPlatform() === "ios";

function goBack(): void {
  const { page } = parseRoute(window.location.pathname, window.location.search);
  const step = backStep(page, { window: shown(".dialog-backdrop, .sheet-backdrop, .terms-backdrop, .home--open"), online: shown("main.room, main.game") });
  if (step === "close") (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  else if (step === "home") window.location.replace(HOME);
  else if (!onIphone()) void App.minimizeApp();
}

export function listenForBack(): void {
  if (!onIphone()) return void App.addListener("backButton", goBack);
  void App.addListener("edgeGesture", (gesture) => {
    if (isBackSwipe(gesture)) goBack();
  });
  App.toggleEdgeGestureHandler({ enabled: true }).catch((problem) => console.warn("No swipe to go back:", problem));
}
