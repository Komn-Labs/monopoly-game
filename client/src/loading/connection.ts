/** What the browser says about the connection (Chrome; Safari and Firefox say nothing). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
  /** Chrome on Android only: "wifi", "cellular", … */
  type?: string;
}

export const connection = (): Connection | undefined => (typeof navigator === "undefined" ? undefined : (navigator as { connection?: Connection }).connection);

/** The player asked for less data (Android's or Chrome's data saver): only what a page needs is fetched, and nothing moves for show. */
export const savesData = (): boolean => connection()?.saveData === true;
