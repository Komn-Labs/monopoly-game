/**
 * The Android app (docs/ANDROID.md): this same page, packed inside an app.
 *
 * Its files are on the phone, so the page's own address says nothing about
 * where the server is: `npm run build:app` builds the server's address in. The
 * website is built without one, and nothing here changes it.
 */
import { LOCAL } from "../route.js";

/** The game server's address in the app ("https://example.com"); null on the website, where the page comes from it. */
export const APP_SERVER: string | null = import.meta.env.VITE_APP_SERVER || null;

/** Whether this page is packed inside the app. */
export const IN_APP = APP_SERVER !== null;

/** The setup page with one person and the rest bots. */
export const LOCAL_BOTS = `${LOCAL}?bots`;

/** Whether the address asks for the setup page with bots. */
export const asksForBots = (search: string): boolean => new URLSearchParams(search).has("bots");
