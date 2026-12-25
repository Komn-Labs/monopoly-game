/**
 * The phone's Back button in the app. It never loses a game by accident:
 *   - an open window or sheet closes, as Escape does on a computer (a window
 *     that needs an answer, like Buy, stays);
 *   - in an online room or game the app goes behind the phone's home screen,
 *     and the seat is still there on return;
 *   - from any other page it goes to the home page (a game on one screen is
 *     saved, and "Play on one screen" goes on with it);
 *   - from the home page it leaves the app, as Back does in other apps.
 * The app loads this (main.tsx); the website never does.
 */
import { App } from "@capacitor/app";
import { HOME, parseRoute, type Route } from "../route.js";

export type BackStep = "close" | "leaveApp" | "home";

export function backStep(page: Route["page"], on: { window: boolean; online: boolean }): BackStep {
  if (on.window) return "close";
  if (page !== "local" && on.online) return "leaveApp";
  return page === "home" ? "leaveApp" : "home";
}

const shown = (selector: string): boolean => document.querySelector(selector) !== null;

function goBack(): void {
  const { page } = parseRoute(window.location.pathname, window.location.search);
  const step = backStep(page, { window: shown(".dialog-backdrop, .sheet-backdrop, .terms-backdrop"), online: shown("main.room, main.game") });
  if (step === "close") (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  else if (step === "home") window.location.replace(HOME);
  else void App.minimizeApp();
}

export function listenForBack(): void {
  void App.addListener("backButton", goBack);
}
