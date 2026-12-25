import { useEffect, useRef } from "react";
import { IN_APP } from "../nativeApp/inApp.js";

/**
 * What a phone can do that a computer window can't (8.4): buzz, keep the
 * screen on while a game is played, and fill the whole screen. Each is
 * skipped where the browser can't do it (an iPhone doesn't buzz, for one).
 */

const VIBRATION_KEY = "boardGame.vibration";

export const canVibrate = (): boolean => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

/** Whether the phone buzzes (on unless the player turned it off). */
export function vibrationOn(): boolean {
  try {
    return localStorage.getItem(VIBRATION_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setVibrationOn(on: boolean): void {
  try {
    localStorage.setItem(VIBRATION_KEY, on ? "on" : "off");
  } catch {
    // Private mode: it is only remembered until the page closes.
  }
}

/** A short buzz, or a pattern of buzzes and pauses in milliseconds. */
export function buzz(pattern: number | number[]): void {
  if (canVibrate() && vibrationOn()) navigator.vibrate(pattern);
}

/** Buzzes once each time `when` turns true (it becomes this player's turn, say). */
export function useBuzzWhen(when: boolean, pattern: number | number[]): void {
  const before = useRef(when);
  useEffect(() => {
    if (when && !before.current) buzz(pattern);
    before.current = when;
  }, [when, pattern]);
}

/** Keeps the screen from going dark while `on` (a game being played), where the browser allows it. */
export function useScreenAwake(on: boolean): void {
  useEffect(() => {
    const wakeLock = typeof navigator === "undefined" ? undefined : navigator.wakeLock;
    if (!on || !wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const ask = () => {
      // The lock is let go whenever the page is hidden: ask again when it is back.
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      wakeLock.request("screen").then(
        (got) => {
          if (stopped) void got.release();
          else lock = got;
        },
        () => {}, // Refused (battery saver, say): the screen goes dark as usual.
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [on]);
}

/** Not in the app: it has no address bar to hide, and its web view refuses. */
export const canFillScreen = (): boolean => !IN_APP && typeof document !== "undefined" && document.fullscreenEnabled === true;

/** Fills the whole screen (no address bar), or goes back. */
export function toggleFillScreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}
