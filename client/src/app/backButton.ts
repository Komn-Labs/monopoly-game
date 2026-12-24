/**
 * The phone's Back button in the app: back a page, and from the first page to
 * the phone's home screen, with the app still open behind it. Without this it
 * would leave the app from any page. The app loads it (main.tsx); the website never does.
 */
import { App } from "@capacitor/app";

export function listenForBack(): void {
  void App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
}
