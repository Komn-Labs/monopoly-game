import { useEffect, useSyncExternalStore } from "react";
import { PLAYER_COLORS } from "@game/shared";
import { TOKENS } from "../board/PlayerToken.js";
import { hasSavedGame } from "../game/useLocalGame.js";
import { connection } from "../loading/connection.js";
import { lastLook } from "../loading/lastLook.js";
import { picturesAtRest, picturesOf } from "../loading/pictures.js";
import { IN_APP } from "../nativeApp/inApp.js";
import { playerPicture } from "../screens/lobbyArt.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { Offer, isApple, wayToInstall, type Device, type WayToInstall } from "./install.js";
import { Notifications } from "./notifications.js";
import { socket } from "../socket.js";
import { Updates } from "./updates.js";
import { keepsWholeGame } from "./whatToKeep.js";

/** This page's one service worker, and Chrome's offer to install the game. */
export const updates = new Updates(typeof navigator === "undefined" ? undefined : navigator.serviceWorker, () => window.location.reload());
export const offer = new Offer();

/** What a game on one screen shows, whoever plays: kept on the phone, so that one can be played with no connection. Not the walks (big): a piece without its walk stands still. */
function everyGame(): string[] {
  const look = LOOKS[lastLook()];
  const pieces = TOKENS.map(({ name }) => name);
  return [...new Set([...picturesOf(look, PLAYER_COLORS.map(({ value }) => value)), ...look.laterPictures, ...pieces.map(playerPicture)])].map((url) => new URL(url, window.location.href).pathname);
}

/** What this page has fetched already: keeping it takes nothing over the line. */
const alreadyHere = (): string[] => performance.getEntriesByType("resource").map(({ name }) => new URL(name)).filter(({ origin }) => origin === window.location.origin).map(({ pathname }) => pathname);

/** Once the page has all it needs itself: the service worker, and what it is to keep. */
let started: Promise<void> | null = null;
async function keepGame(oneScreen: boolean, justInstalled = false): Promise<void> {
  started ??= picturesAtRest().then(() => updates.start());
  await started;
  const { saveData, type } = connection() ?? {};
  const whole = keepsWholeGame({ oneScreen, installed: justInstalled || installed(), savesData: saveData === true, wifi: type === "wifi" || type === "ethernet" });
  await updates.keep([...alreadyHere(), ...(whole ? everyGame() : [])]);
}

/** Keeps the game on this device (the built website only), and asks for a new version when the page is looked at again. `local`: the one-screen game is open. */
export function useKeptGame(local: boolean): void {
  useEffect(() => {
    if (!import.meta.env.PROD || IN_APP) return;
    void keepGame(local || hasSavedGame());
    // This page stays in the browser: only the event says that the game is on the home screen now.
    const added = () => void keepGame(local || hasSavedGame(), true);
    window.addEventListener("appinstalled", added);
    return () => window.removeEventListener("appinstalled", added);
  }, [local]);
  useEffect(() => {
    if (!import.meta.env.PROD || IN_APP) return;
    const look = () => document.visibilityState === "visible" && void updates.ask();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, []);
}

const nothing = (): boolean => false;

/** Whether a new version waits for the player's "Update". */
export const useNewVersion = (): boolean => useSyncExternalStore(updates.subscribe, updates.waiting, nothing);

/** Opened from the home screen: no browser bar. (An iPhone says it its own way.) */
const installed = (): boolean => window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone === true;

const device = (): Device => ({ userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints, installed: installed(), inApp: IN_APP });

/** How this player can put the game on their home screen, or null: they have, or their browser can't. */
export function useWayToInstall(): WayToInstall {
  const offered = useSyncExternalStore(offer.subscribe, offer.here, nothing);
  return typeof window === "undefined" || typeof navigator === "undefined" ? null : wayToInstall(device(), offered);
}

/** A service worker that hasn't come after this long never will (private windows). */
const LONGEST_START_MS = 15_000;
/** The built website, in a browser that has it all. Not in our Android app: its window has no Web Push. */
const canNotify = typeof window !== "undefined" && import.meta.env.PROD && !IN_APP && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Calling this player back to their game (13.9). */
export const notifications = new Notifications(
  {
    key: async () => {
      const reply = await socket.emitWithAck("push:key");
      return reply.ok ? reply.key : null;
    },
    callAt: async (address) => (await socket.emitWithAck("push:on", address)).ok,
    stop: () => void (socket.connected && socket.emitWithAck("push:off").catch(() => {})),
  },
  canNotify
    ? {
        permission: () => Notification.permission,
        ask: () => Notification.requestPermission(),
        worker: () => Promise.race([navigator.serviceWorker.ready, new Promise<null>((done) => setTimeout(() => done(null), LONGEST_START_MS))]),
        isBrave: async () => (await (navigator as { brave?: { isBrave?(): Promise<boolean> } }).brave?.isBrave?.()) === true,
      }
    : null,
  typeof window === "undefined" ? null : localStore(),
  typeof window !== "undefined" && import.meta.env.PROD && !IN_APP && isApple(device()) && !installed(),
);
