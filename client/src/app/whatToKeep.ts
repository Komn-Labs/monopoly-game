/** What is known about this player when the page has come to rest. */
export interface Situation {
  /** The game on one screen is open, or one is saved here. */
  oneScreen: boolean;
  /** Opened from the home screen, or just put there. */
  installed: boolean;
  savesData: boolean;
  /** Known to be on Wi-Fi: only Chrome on Android says so. */
  wifi: boolean;
}

/**
 * Whether to fetch every piece's pictures too, so that any game on one screen has all of them with no connection (13.8). They are
 * another 1.7 MB: not for everyone who only looks at the home page (13.7), but for who plays that way, has the game on their
 * home screen, or doesn't pay for it. For everyone else, what the page has fetched itself is kept.
 */
export const keepsWholeGame = ({ oneScreen, installed, savesData, wifi }: Situation): boolean => !savesData && (oneScreen || installed || wifi);
