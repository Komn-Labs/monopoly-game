/**
 * What the page says of itself when it connects, for the numbers of the admin
 * page (docs/ADMIN.md, section 6): what it is shown on, and whether it is the
 * home page or a room's link, and by which of our own posts it was opened. Not
 * which room, and nothing about who.
 */
import type { Route } from "./route.js";

export interface Shown {
  /** The phone layout, and a finger. */
  phone: boolean;
  touch: boolean;
}

export const deviceName = ({ phone, touch }: Shown): "phone" | "tablet" | "computer" => (phone && touch ? "phone" : touch ? "tablet" : "computer");
export const firstPage = ({ page }: Route): "home" | "invite" => (page === "room" ? "invite" : "home");

/** The code of the post whose link opened the home page (`/?ref=fb-a-01`), or null. The server counts it only if we made it. */
export function postCode({ page }: Route, search: string): string | null {
  const code = new URLSearchParams(search).get("ref")?.toLowerCase() ?? "";
  return page === "home" && /^[a-z0-9-]{1,32}$/.test(code) ? code : null;
}
