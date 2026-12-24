/**
 * The app gets the game's new files from the website, without a new APK.
 *
 * Every deploy has them at `/app/game.zip` (scripts/pack-app.ts), built with the
 * server they belong to. The plugin only does what this file asks: its own
 * service, updates and statistics are off (capacitor.config.json). It goes back to
 * the files before if the new ones don't start (`gameStarted` never comes).
 */
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { APP_SERVER } from "./packaged.js";

/** Tells the plugin that these files work. */
export function gameStarted(): void {
  CapacitorUpdater.notifyAppReady().catch((problem) => console.warn("The updater didn't answer:", problem));
}

/** Downloads the newest game and opens it; the page is gone when this works. Throws if it can't. */
export async function updateGame(): Promise<void> {
  const files = await CapacitorUpdater.download({ url: `${APP_SERVER}/app/game.zip`, version: `1.0.${Math.floor(Date.now() / 1000)}` });
  await CapacitorUpdater.set({ id: files.id });
}
