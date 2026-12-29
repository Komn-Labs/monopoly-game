/**
 * The Android and iPhone apps (docs/ANDROID.md, docs/IOS.md): this same page, packed inside an app.
 *
 * Its files are on the phone, so the page's own address says nothing about
 * where the server is: `npm run build:app` (`build:ios`) builds the server's address in. The
 * website is built without one, and nothing here changes it. The app shows the
 * same pages as the website: only what a phone app needs is different.
 */

/** The game server's address in the app ("https://example.com"); null on the website, where the page comes from it. */
export const APP_SERVER: string | null = import.meta.env.VITE_APP_SERVER || null;

/** Whether this page is packed inside the app. */
export const IN_APP = APP_SERVER !== null;
